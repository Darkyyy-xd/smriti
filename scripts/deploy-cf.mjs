/**
 * scripts/deploy-cf.mjs
 * -------------------------------------------------------------------------
 * Zero-dependency direct deployer to Cloudflare Workers:
 *   https://smriti.smrititutor.workers.dev
 *
 * Uses existing resources already created on account fd02c7e5942d3d184ee9dac68a8aa21d:
 *   - Subdomain: smrititutor.workers.dev
 *   - KV namespace: SMRITI_KV (91ae9a5f341440bd9b26eb7f4ab57470)
 *
 * Usage:
 *   CLOUDFLARE_API_TOKEN=<your_token> node scripts/deploy-cf.mjs
 *
 * Reads GENIFFY_API_KEY strictly from .env (never hardcoded or committed)
 * and binds it as an encrypted Cloudflare Worker secret_text binding.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import 'dotenv/config';

const ACCOUNT_ID = 'fd02c7e5942d3d184ee9dac68a8aa21d';
const SCRIPT_NAME = 'smriti';
const KV_NAMESPACE_ID = '91ae9a5f341440bd9b26eb7f4ab57470';
const CF_API = 'https://api.cloudflare.com/client/v4';

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const geniffyKey = process.env.GENIFFY_API_KEY?.trim();

if (!token) {
  console.error('Missing CLOUDFLARE_API_TOKEN env var.');
  console.error('Create one at https://dash.cloudflare.com/profile/api-tokens (Edit Cloudflare Workers template), then run:');
  console.error('  CLOUDFLARE_API_TOKEN=your_token node scripts/deploy-cf.mjs');
  process.exit(1);
}
if (!geniffyKey) {
  console.error('Missing GENIFFY_API_KEY in .env');
  process.exit(1);
}

const authHeaders = { Authorization: `Bearer ${token}` };

function walk(dir, base = dir) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walk(full, base));
    else out.push('/' + path.relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

async function uploadAssets() {
  const files = walk('dist');
  const manifest = {};
  const byHash = {};
  for (const rel of files) {
    const buf = fs.readFileSync(path.join('dist', rel.slice(1)));
    const ext = path.extname(rel).slice(1);
    const hash = crypto.createHash('sha256').update(buf.toString('base64') + ext).digest('hex').slice(0, 32);
    manifest[rel] = { hash, size: buf.length };
    byHash[hash] = {
      buf,
      type: ext === 'html' ? 'text/html' : ext === 'js' ? 'application/javascript' : ext === 'css' ? 'text/css' : 'application/octet-stream',
    };
  }

  const sessRes = await fetch(`${CF_API}/accounts/${ACCOUNT_ID}/workers/scripts/${SCRIPT_NAME}/assets-upload-session`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ manifest }),
  });
  const sessJson = await sessRes.json();
  if (!sessJson.success) throw new Error(`assets-upload-session failed: ${JSON.stringify(sessJson)}`);

  let completionJwt = sessJson.result.jwt;
  const buckets = sessJson.result.buckets || [];
  if (buckets.length === 0) {
    console.log('✓ All static assets already present on Cloudflare edge.');
    return completionJwt;
  }

  for (const bucket of buckets) {
    const fd = new FormData();
    for (const hash of bucket) {
      const f = byHash[hash];
      fd.append(hash, new Blob([f.buf.toString('base64')], { type: f.type }), hash);
    }
    const upRes = await fetch(`${CF_API}/accounts/${ACCOUNT_ID}/workers/assets/upload?base64=true`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sessJson.result.jwt}` },
      body: fd,
    });
    const upJson = await upRes.json();
    if (!upJson.success) throw new Error(`assets upload failed: ${JSON.stringify(upJson)}`);
    if (upJson.result?.jwt) completionJwt = upJson.result.jwt;
  }
  console.log(`✓ Uploaded ${files.length} static assets.`);
  return completionJwt;
}

async function deploy() {
  const completionJwt = await uploadAssets();
  const workerCode = fs.readFileSync('dist-worker/worker.min.js', 'utf8');

  const metadata = {
    main_module: 'worker.js',
    compatibility_date: '2026-12-19',
    observability: {
      enabled: true,
      traces: { enabled: true },
    },
    assets: {
      jwt: completionJwt,
      config: {
        not_found_handling: 'single-page-application',
        run_worker_first: ['/api/*'],
      },
    },
    bindings: [
      { type: 'assets', name: 'ASSETS' },
      { type: 'kv_namespace', name: 'SMRITI_KV', namespace_id: KV_NAMESPACE_ID },
      { type: 'secret_text', name: 'GENIFFY_API_KEY', text: geniffyKey },
    ],
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('worker.js', new Blob([workerCode], { type: 'application/javascript+module' }), 'worker.js');

  const putRes = await fetch(`${CF_API}/accounts/${ACCOUNT_ID}/workers/scripts/${SCRIPT_NAME}`, {
    method: 'PUT',
    headers: authHeaders,
    body: form,
  });
  const putJson = await putRes.json();
  if (!putJson.success) throw new Error(`Worker deploy failed: ${JSON.stringify(putJson)}`);
  console.log(`✓ Worker "${SCRIPT_NAME}" deployed!`);

  const subRes = await fetch(`${CF_API}/accounts/${ACCOUNT_ID}/workers/scripts/${SCRIPT_NAME}/subdomain`, {
    method: 'POST',
    headers: { ...authHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled: true }),
  });
  const subJson = await subRes.json();
  if (!subJson.success) throw new Error(`Subdomain enable failed: ${JSON.stringify(subJson)}`);
  console.log('✓ LIVE URL: https://smriti.smrititutor.workers.dev');
}

deploy().catch((err) => {
  console.error(err);
  process.exit(1);
});

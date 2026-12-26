import React, { useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import { AuthUser, ConsentRecord } from '../types';

interface ConsentPanelProps {
  user: AuthUser;
  consent: ConsentRecord | null;
  onConsentChange: (consent: ConsentRecord | null) => void;
}

export const ConsentPanel: React.FC<ConsentPanelProps> = ({ user, consent, onConsentChange }) => {
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('parent');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (consent && consent.status === 'active') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-2 text-xs text-emerald-900">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            <strong>Permission Active</strong> ({consent.grantedAt.slice(0, 10)})
            {consent.guardianName ? ` · Parent/Guardian: ${consent.guardianName}` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (!window.confirm('Withdraw permission? This will permanently erase your saved learning history and progress.')) {
              return;
            }
            setSaving(true);
            try {
              await api.withdrawConsent();
              onConsentChange(null);
            } finally {
              setSaving(false);
            }
          }}
          disabled={saving}
          className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
        >
          Withdraw &amp; Delete My Data
        </button>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await api.grantConsent({
        guardianName: user.isMinor ? guardianName : undefined,
        guardianPhone: user.isMinor ? guardianPhone : undefined,
        guardianRelation: user.isMinor ? guardianRelation : undefined,
      });
      onConsentChange(res.consent);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save permission');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-950 shadow-xs"
    >
      <div className="mb-3 flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <h3 className="text-sm font-bold">
            {user.isMinor
              ? 'Parent or Guardian Permission Required'
              : 'Permission Required to Save Progress'}
          </h3>
          <p className="mt-0.5 text-amber-900/90">
            Before saving your practice answers, please confirm permission. Your data is used only for personalized math practice and helping your teacher plan class lessons. You can withdraw permission and delete all saved data at any time.
          </p>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
          {error}
        </div>
      )}

      {user.isMinor && (
        <div className="mb-3 grid gap-2.5 sm:grid-cols-3 sm:gap-3">
          <input
            type="text"
            required
            placeholder="Parent / Guardian Name"
            value={guardianName}
            onChange={(e) => setGuardianName(e.target.value)}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-2 text-base outline-none focus:border-[#1e293b] sm:min-h-0 sm:text-xs"
          />
          <input
            type="tel"
            required
            placeholder="Guardian Phone (+91...)"
            value={guardianPhone}
            onChange={(e) => setGuardianPhone(e.target.value)}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-2 text-base outline-none focus:border-[#1e293b] sm:min-h-0 sm:text-xs"
          />
          <select
            value={guardianRelation}
            onChange={(e) => setGuardianRelation(e.target.value)}
            className="min-h-[40px] rounded-lg border border-amber-300 bg-white px-3 py-2 text-base outline-none sm:min-h-0 sm:text-xs"
          >
            <option value="parent">Parent</option>
            <option value="legal_guardian">Legal Guardian</option>
          </select>
        </div>
      )}

      <button
        type="submit"
        disabled={saving}
        className="min-h-[42px] w-full rounded-xl bg-[#1e293b] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0f172a] disabled:opacity-50 sm:min-h-0 sm:w-auto"
      >
        {saving ? 'Saving...' : 'Give Permission & Start Learning'}
      </button>
    </form>
  );
};

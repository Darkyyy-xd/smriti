# DPDP Act 2023 Legal Review Checklist

> **Status: PENDING EXTERNAL COUNSEL CONFIRMATION**
> Engineering safeguards below are implemented in code, but formal legal sign-off is required before onboarding real students or schools.

## Open Decisions for Counsel

1. **Data Fiduciary Identification**
   - Who is the Data Fiduciary under the Digital Personal Data Protection (DPDP) Act, 2023: the **school / coaching centre** issuing accounts, or **SmritiTutor**?
   - If the school/centre is the Data Fiduciary and SmritiTutor is a Data Processor, execute a Data Processing Agreement (DPA) defining permitted processing instructions, breach notification timelines, and sub-processor disclosure (Geniffy Cloud, LLM provider).
   - Set `DATA_FIDUCIARY_NAME` in deployment configuration once confirmed.

2. **Verifiable Parental Consent (Children Under 18 — Section 9)**
   - Confirm acceptable verification mechanisms for parental/guardian identity (e.g., guardian phone OTP verification vs. signed school onboarding consent form + DigiLocker/Aadhaar virtual token where mandated by DPDP Rules).
   - Confirm consent notice language availability (English and Bengali — Section 5(3) / Eighth Schedule).
   - Verify that the current technical gate meets requirements:
     - `consents` table logs `user_id`, `guardian_name`, `guardian_phone`, `guardian_relation`, `purpose`, `is_minor_consent`, `consent_version`, `granted_at`, `withdrawn_at`, `ip_hash`, `user_agent`.
     - **No attempt can be saved without an active consent record** (`requireConsent` middleware on `POST /api/attempt`).
     - Consent withdrawal (`DELETE /api/consent` or `POST /api/consent/withdraw`) immediately calls `forgetSpace` on Geniffy and marks consent `withdrawn`.

3. **Retention Period & Automated Deletion**
   - Confirm retention duration for:
     - Raw attempt text / student reasoning (`attempts` table)
     - Consent audit logs (typically retained longer as proof of lawful processing/withdrawal)
     - Session & OTP challenge rows (short TTL purge)
     - Geniffy student memory spaces (`student_<id>`)
     - De-identified batch aggregates (`batch_aggregates`)
   - Set `DATA_RETENTION_DAYS` after counsel sign-off and attach a scheduled purge job.

4. **Data Minimization & Third-Party Transfers**
   - In live mode (`GENIFFY_API_KEY` set), **no local mirror of Geniffy memory text is stored** in Postgres or local disk; only Geniffy IDs (`geniffy_source_id`, `geniffy_memory_id`), topic, misconception ID, and status are stored.
   - Confirm cross-border transfer rules (Section 16) for Geniffy Cloud and any configured LLM API (Gemini / OpenAI).

5. **Prohibition on Tracking / Targeted Ads (Section 9(3))**
   - Confirm that misconception analytics and batch-level aggregation strictly serve educational tutoring and do not constitute behavioural monitoring or targeted advertising directed at children.

6. **Grievance Officer & Rights Workflow**
   - Designate a Grievance Officer and publish contact details in the app footer / consent notice.
   - Document SLA for erasure requests (already technically wired to `DELETE /api/memory` and `DELETE /api/consent`).

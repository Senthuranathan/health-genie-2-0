# Health Genie 2.0
A private, account-backed personal healthcare application prototype. The UI has one symptom-note input in English, history matching, a report library and a clinician-summary download.

## What runs now
- Six English-only screens reference the owner’s previous model: Dashboard, Symptom Checker, Reports, Metrics, Medical History, and Privacy & Profile. No preloaded examples or AI availability badge.
- R2-backed metrics (including paired blood pressure), descriptive trend chart, history records, and display alias; JSON data summary export.
- Sites account sign-in and per-user storage isolation.
- Cloudflare Worker with R2 object storage for journal notes and uploaded reports.
- Record, list, download, and delete supported reports. TXT and CSV extract simple unit/value rows. Text PDFs extract selected rows in the browser with the bundled PDF.js worker (first three pages only), using the same upload route as a selected fictional file. Scanned PDFs and images are stored without OCR or interpretation.
- English text mentions and duration extraction, plus keyword overlap with past notes. This is deterministic parsing, not an AI diagnosis.
- No external AI API receives journal entries. The developer trial sends only allowlisted fictional cases to Infermedica when server secrets are configured; it does not read notes, profile or reports. Demo users must use fictional notes and reports, not real patient files.

## Release sequence
1. Verify private sign-in, cross-account isolation, persistence, original-file download, and user deletion.
2. Add an evaluated information-extraction layer for messy text and scanned reports, after choosing an approved service and checking data retention and cost. Use fictional fixtures and test against human-labeled outputs.
3. Scope clinical condition matching and urgency separately with a clinician, an approved dataset and a validation protocol. No risk or accuracy claims until evaluated.

Design references were the symptom-entry flow described by Ada and organizing records as a timeline. Health Genie's interface and code are original.
- https://ada.com/help/how-do-i-start-a-symptom-assessment/
- https://www.who.int/publications/i/item/9789240084759/

Run `python3 scripts/make-demo-pdf.py`, `python3 scripts/embed.py`, `node test.mjs`, `bash scripts/build.sh`, and `node scripts/validate-artifact.mjs`.

## Infermedica developer trial
Use hosting secrets INFERMEDICA_APP_ID and INFERMEDICA_APP_KEY. Never commit values. A private authenticated trial button sends a selected, allowlisted fictional case with Dev-Mode enabled. No user-submitted symptoms or records are sent, and the trial is not clinical validation. The scenario list uses provider symptom IDs from https://developer.infermedica.com/documentation/overview/medical-content/available-symptoms/.

The fictional interview mode presents provider-generated follow-up questions (single or grouped), accepts only the offered answer choices, and repeats the assessment with accumulated fictional evidence and the same provider interview ID. It stops when the provider recommends ending, no supported question remains, or the five-answer demo cap is reached. A short-lived, account-scoped session is overwritten on restart and deleted on completion; daily limits also apply. The UI explicitly distinguishes this trial from a clinical assessment. Reference: https://developer.infermedica.com/documentation/engine-api/build-your-solution/diagnosis/

Custom fictional assessment: enter non-identifying adult fictional symptoms in English, review locally extracted supported features and explicitly select the fictional observations. Only allowlisted provider codes and fictional age/sex (not raw text or journals) are sent to Infermedica. Time wording is displayed without inferring symptom-specific duration. Emergency provider categories are visibly marked for fictional testing, not clinical decisions. Supported concept mapping: https://developer.infermedica.com/documentation/overview/medical-content/available-symptoms/

For fictional chest pain with shortness of breath, dizziness, or explicit sudden/severe pain, the review shows a general emergency safety notice independently of the API result. This is a limited text cue, not a validated triage system. Reference: https://www.nhs.uk/symptoms/chest-pain/.

## Independent account-based staging
The `standalone/` directory includes an independent branded login page, invitation-only signup, SQLite-backed sessions and separate fictional records. It is a local developer staging application, not the hosted ChatGPT Sites login. Run `npm start` with Node.js 24+, then open http://127.0.0.1:3000. See [standalone/README.md](standalone/README.md) for invitation creation, tests and deployment constraints. Never upload the local database.

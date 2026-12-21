# Health Genie 2.0
A personal healthcare application prototype for organizing your own health information. The UI has one symptom-note input in English, history matching, a report library and a clinician-summary download.

## What runs now
- Six English-only screens reference the owner’s previous model: Dashboard, Symptom Checker, Reports, Metrics, Medical History, and Privacy & Profile. No preloaded examples or AI availability badge.
- R2-backed metrics (including paired blood pressure), descriptive trend chart, history records, and display alias; JSON data summary export.
- Sites account sign-in and per-user storage isolation.
- Cloudflare Worker with R2 object storage for journal notes and uploaded reports.
- Record, list, download, and delete supported reports. TXT and CSV extract simple unit/value rows. Text PDFs extract selected rows in the browser with the bundled PDF.js worker (first three pages only), using the same upload route as a selected fictional file. Scanned PDFs and images are stored without OCR or interpretation.
- English text mentions and duration extraction, plus keyword overlap with past notes. This is deterministic parsing, not an AI diagnosis.
- No external AI API receives entries. Demo users must use fictional notes and reports, not real patient files.

## Release sequence
1. Verify private sign-in, cross-account isolation, persistence, original-file download, and user deletion.
2. Add an evaluated information-extraction layer for messy text and scanned reports, after choosing an approved service and checking data retention and cost. Use fictional fixtures and test against human-labeled outputs.
3. Scope clinical condition matching and urgency separately with a clinician, an approved dataset and a validation protocol. No risk or accuracy claims until evaluated.

Design references were the symptom-entry flow described by Ada and organizing records as a timeline. Health Genie's interface and code are original.
- https://ada.com/help/how-do-i-start-a-symptom-assessment/
- https://www.who.int/publications/i/item/9789240084759/

Run `python3 scripts/make-demo-pdf.py`, `python3 scripts/embed.py`, `node test.mjs`, `bash scripts/build.sh`, and `node scripts/validate-artifact.mjs`.

## Hosting and secrets
The source does not include a live site ID, credentials, or user records. Register your own ChatGPT Site and set its project ID in the hosting manifest before deploying. Use fictional data only. An external medical API is not configured. Keep API keys out of commits and frontend code; configure them as server-side deployment secrets only after selecting and verifying the integration.

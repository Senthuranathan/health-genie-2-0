# Health Genie 2.0 — Independent Login & Authentication (developer staging)

This local-only developer build provides the original blue-and-white Health Genie login, independent account registration, a one-time invitation per member, and server-side account-specific fictional records. It does not replace the current ChatGPT-hosted private prototype, and must not process real patient information.

## Start locally

Requirements: Node.js 24 or newer and Python 3 if regenerating the existing Worker bundle.

From the repository root:

1. Run `npm start` and open http://127.0.0.1:3000.
2. In a separate terminal, run `npm run invite -- learner@example.test` to generate a one-time invitation for a fictional test member. Share invitations securely with the intended member; the code expires in 24 hours. Use a fresh invite for each test account.
3. Select **Create an Account**, enter the intended test email, a new password of at least 12 characters, and the invitation. Sign in and test fictional records.
4. Sign out and log back in to check persistence. Create another account to test that its notes and reports are separate.
5. Run `npm test` to run journal, symptom, and independent authentication tests.

SQLite database defaults to `.hg-data/health-genie.sqlite` (ignored by Git). `HG_DB_PATH` may override this; both the CLI and server must use the same value. Keep this directory private. Passwords are salted and stored as scrypt hashes, while session and invitation tokens are stored as SHA-256 hashes. Sessions expire after eight hours and are revoked on logout. Cookies are HttpOnly and SameSite=Strict; Secure is required for HTTPS. The app validates request Origin and ignores client-supplied user identities. Login attempts are limited. The database is not encrypted by this prototype, and data backup, recovery, account lifecycle, and independent security review remain necessary.

## API credentials and trial

The existing fictional symptom checker uses only server-side `INFERMEDICA_APP_ID` and `INFERMEDICA_APP_KEY` environment variables, if configured. The server works without credentials for login and record tests; provider assessments then show that credentials are missing. Never add credential values to source files or Git. Only the developer trial's fictional, non-identifying examples are supported.

## External hosting

This staging server binds to loopback, not a public network. Keep the current private ChatGPT Site for the live fictional demonstration. Independent external hosting will require a reviewed HTTPS configuration, durable private database volume, dedicated secrets, backup/restore, access control, security review and deployment testing. Do not expose this local staging server to the public internet or use it for actual patient records. A real-patient pilot also requires provider authorization, clinical validation, consent, appropriate data governance, and compliant hosting.

Security references:
- https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html

# Shivam Goel | Portfolio

The static portfolio and its Node.js 24 API deploy together from the repository root. Vercel builds `public/` into `dist/` and runs `api/` in Singapore. The API uses a reusable pg pool against the Neon pooler. All durable state lives in PostgreSQL.

## Deployment

1. Keep the existing project linked to GitHub. Use the Other preset, the repository root, `node build.mjs` and output directory `dist`. Enable Vercel system environment variables. Node 24 is pinned in the root package.
2. Run [001-functions.sql](migrations/001-functions.sql) once per database as its owner. It preserves existing enquiries, adds expiring auth state and grants access to the named API roles. The application never runs DDL.
3. Assign the variables below in Vercel. Use branch-specific preview variables and redeploy following any change. Never put credentials in public assets, logs or Git.
4. Test a protected preview before merging to main. The preview uses its own Neon branch, an empty database named `portfolio_preview` on that branch and a distinct application role. Do not use the inherited production database for QA. Production uses `portfolio`.
5. Add the production site and, when testing Google login, the stable branch URL to the Web client in Google Cloud → Google Auth Platform → Clients → Authorized JavaScript origins. Enter HTTPS origins without paths or trailing slashes. Google Identity Services uses a popup and a JavaScript callback. This flow needs no client secret or redirect URI. Keep the Render origin during the fallback period.

| Variable | Production | Preview |
| --- | --- | --- |
| DATABASE_URL | Sensitive pooled Neon URL for portfolio_api | Sensitive pooled branch URL for portfolio_preview_api |
| SITE_ORIGIN | https://shivam-goel-portfolio-82.vercel.app | Unset |
| INBOX_KEY | Sensitive random 48–128 lowercase hex characters | Separate random key |
| INBOX_EMAIL | Lowercase owner Gmail address | Same approved owner |
| GOOGLE_CLIENT_ID | Web OAuth client ID | Web client authorized for the branch origin |

Vercel supplies VERCEL_ENV, VERCEL_URL and VERCEL_BRANCH_URL. Preview requests must match their own deployment or branch hostname. Every POST requires the exact matching Origin. Production accepts only SITE_ORIGIN. PUBLIC_API_ORIGIN is unused by this version and can stay for rollback.

## Endpoints

- POST /api/contact accepts JSON up to 8192 bytes. Required fields are id (UUID v4), sender, email and message. The company honeypot must be empty. The same request ID and content return 200 on a confirmed retry, a new save returns 201 after commit, and conflicting content returns 409. Limits are three per address in 15 minutes and 30 globally in one minute. Indexed enquiry timestamps age out of the rolling counts automatically. This does not purge correspondence.
- GET /api/ready and GET /api/healthz check the database. Neither endpoint lists messages.
- For the private bookmark, use the site origin followed by `/api/`, the first 16 characters of INBOX_KEY, a `#`, and the remaining characters. Keep this bookmark private. The browser removes the fragment and submits its value in a same-origin JSON body. Only the routing prefix reaches URL logs. To rotate access, replace the key and redeploy.
- GET and POST /api/auth/google require a live challenge or session. The backend checks the Google signature, issuer, audience, expiry, nonce, verified owner email and subject. The challenge expires in 10 minutes and is consumed atomically. A session lasts one hour. Only token digests are stored. Rows are scoped to the origin, owner, key and client. Expired rows cannot grant access and are pruned on subsequent login attempts.
- The private inbox shows 25 messages per page. Reply opens a Gmail draft. POST /api/logout revokes the session. Reopen the full private bookmark after logout.

## Verification and rollback

Use Node 24. Run `npm ci`, `npm ci --prefix server`, `npm run build`, and `npm test`. For integration coverage set TEST_DATABASE_URL to a disposable **local** Postgres database with permission to create schemas. Tests create and drop randomized schemas. With the variable unset, database tests skip. Use a real browser on the protected preview to check the form and sign in with the owner account. Check duplicate retries against the preview database only.

The previous Render service, its independent package in `server/`, render.yaml and the old production variables are retained. If rollback is needed, restore the previous working Vercel deployment. Existing Render code reads the same enquiry table and ignores the extra auth table. Retire the service only after the owner confirms the production form works.

## Portfolio visuals

The AppTeam screenshot was captured from a local production build of ShivamGoel82/AppTeam-Website at 1440 × 900. The NIMBUS phone layouts illustrate the game flow with role illustrations and marks from appteam-nith/Nimbus-2k26-Frontend. The Fire Weather form is a mockup using the input order from ShivamGoel82/Fire-Weather-Index-Prediction. Its sample inputs [33, 54, 13, 0, 88.2, 9.9, 6.4, 1, 0] give a rounded Ridge prediction of 7.77. Brand icons come from Simple Icons. When changing the production domain update the QR SVG, canonical URL and social preview metadata together.

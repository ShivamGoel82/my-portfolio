# my-resume

Shivam Goel | Portfolio

Static HTML, CSS and JavaScript on Vercel, a Node.js 24 contact API on Render, and PostgreSQL for private enquiries. The front-only ID card uses pointer events and a damped spring. The résumé QR resolves through the /CV rewrite on the production domain. The résumé and web portrait are public assets.

## Deployment

1. Use a dedicated PostgreSQL database. Apply server/schema.sql once as owner. Give the API a separate role with database access, schema usage and table read/write permissions. Set SCHEMA_READY=true to skip DDL. When unset, the API initializes the schema itself and needs owner permissions.
2. On Render, import the repository with render.yaml or create a Node service rooted at server. Use npm ci --omit=dev to build, npm start to run, and /healthz as the health check. Set DATABASE_URL to the private connection string in the service environment. Set FRONTEND_ORIGIN to the production Vercel origin, including https and no path. Update it if you switch domains.
3. On Vercel, use the repository root with the Other preset. Set PUBLIC_API_ORIGIN to the public HTTPS origin of the Render service. The build writes only that origin to dist/config.js. Deploy again after any API URL change. Use the stable production URL for the contact form. Preview domains are excluded by default.
4. Send a test message and check the private database. Keep the public email link as a fallback. This version stores enquiries and does not send email notifications.

## Reading messages

Configure Google Identity Services with a Web OAuth client. Add the Render HTTPS origin to Authorized JavaScript origins. Set GOOGLE_CLIENT_ID, INBOX_ORIGIN (the exact Render origin), INBOX_EMAIL (lowercase owner Gmail address) and INBOX_KEY (a long random URL segment) in the service environment. Never commit the private link or any session credentials.

Bookmark the Render origin followed by a slash and the INBOX_KEY value. The one-time login challenge lasts ten minutes. The server checks the Google ID token and verified owner email before querying the inbox. Sessions are local to one Render instance and expire after one hour or on restart. Reply opens a Gmail draft for review.

For direct access, run this in a private database console. Only grant database access to authorized users.

```sql
SELECT received_at, sender, email, message
FROM portfolio_enquiries
ORDER BY received_at DESC
LIMIT 50;
```

Messages remain until deleted by the owner. Review and remove old messages periodically. There is no public inbox or list endpoint. Per-sender and global submission limits discourage spam. CORS limits browser origins and is not authentication.

## Local development

Use Node.js 24. Install the server dependencies with `npm ci --prefix server`. Set DATABASE_URL to a local PostgreSQL URL and FRONTEND_ORIGIN to http://127.0.0.1:4173. Run `npm start --prefix server` and in a separate terminal run `node build.mjs` then `python -m http.server 4173 --bind 127.0.0.1 --directory dist`. The local build uses the API at http://127.0.0.1:8080 by default.

Run `npm test --prefix server` for the API checks. Set TEST_DATABASE_URL to a disposable local Postgres database for the integration test. It uses a randomly named schema and drops that schema at the end.


## Portfolio visuals

The AppTeam screenshot was captured from a local production build of ShivamGoel82/AppTeam-Website at 1440 × 900. The NIMBUS phone layouts illustrate the game flow with role illustrations and marks from appteam-nith/Nimbus-2k26-Frontend. The Fire Weather form is a mockup using the input order from ShivamGoel82/Fire-Weather-Index-Prediction. Its sample inputs [33, 54, 13, 0, 88.2, 9.9, 6.4, 1, 0] give a rounded Ridge prediction of 7.77. Brand icons come from Simple Icons. When changing the production domain update the QR SVG, canonical URL and social preview metadata together.

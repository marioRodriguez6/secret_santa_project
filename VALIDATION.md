# Verification

- `npm test` runs structure checks for row-level security, draw invariants, assignment privacy, and the PWA manifest.
- `npm run build` validates the Vite production bundle. Set both public Supabase variables when testing the deployment build.
- `node tests/production-smoke.mjs` uses disposable accounts to test the live authentication, access policies, exchange and wishlist flows, draw rollback and concurrency, and live SIMAN catalog search.

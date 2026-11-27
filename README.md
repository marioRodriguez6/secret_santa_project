# Mi Santa Secreto

A Spanish-language Secret Santa PWA built with Vite and Supabase. The organizer creates an exchange, shares its invitation, sets optional exclusions, and draws once. Participants see their own assignment and their recipient's wishlist. A draw requires at least two participants and allows up to 40.

## Accounts and installation

Create a username and a password of at least 12 characters. Accounts have no email recovery. Use a password manager to save your username and password. Share invitation links only with the intended participants.

On iPhone, open the app in Safari and select Share → Add to Home Screen. On Android, use your browser's install menu. Exchange activity requires an internet connection. The service worker offers an offline screen and caches public assets.

## Development

Use Node 22 or newer. Run `npm ci`, copy `.env.example` to `.env.local`, and set the Supabase URL and publishable key. Run `npm run dev`, `npm test`, and `npm run build`.

Apply the SQL in `supabase/migrations` in order to a fresh Supabase project. Deploy the `register` and `catalog` Edge Functions with gateway JWT verification disabled. Registration is public and capped at 30 attempts per hour across the project. Catalog validates the caller through Supabase Auth. The registration function uses Supabase's server-provided service-role credential. Keep that credential out of the browser and Git.

On Vercel, use the Vite framework and set the two variables from `.env.example` for the production build. HTTPS is required for service workers. For deployment validation, run `node tests/production-smoke.mjs` with the two variables exported, then remove the disposable exchange and accounts it reports using the project administrator.

## SIMAN search

Product search uses SIMAN El Salvador's public storefront catalog. Stock and prices can change. The app provides external search links and manual wishlist entry when the catalog is unavailable.


## Google sign-in

Create a Google OAuth web application. Register the project callback URL
`https://bbywysekjkokfrhhptej.supabase.co/auth/v1/callback` as an authorized redirect URI.
In Supabase Auth, enable the Google provider and enter the OAuth client ID and client secret there.
Set the Auth Site URL to `https://mi-santa-secreto.vercel.app/` and allow that exact URL as a redirect.
Keep the client secret out of Git, Vercel frontend environment variables, and client code.
The app uses PKCE and keeps Google provider tokens out of persistent browser storage.
Username accounts use a separate identity, so a new Google sign-in does not inherit older exchanges.

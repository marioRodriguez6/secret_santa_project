# Mi Santa Secreto

A Spanish-language Secret Santa PWA built with Vite and Supabase. The organizer creates an exchange, shares its invitation, sets optional exclusions, and draws once. Participants see their own assignment and their recipient's wishlist. A draw requires at least two participants and allows up to 40.

## Accounts and installation

Register with a username of 5–30 characters and a password of at least 12 characters. Email is optional. Usernames are unique, including when they differ only in capitalization. A supplied email is reserved when the account is created, even before verification. Accounts created without a real email can still sign in with their username. An exchange asks for a separate participant name, which must be unique within that exchange. Capitalization and extra whitespace do not distinguish participant names. Share invitation links only with the intended participants.

On iPhone, open the app in Safari and select Share → Add to Home Screen. On Android, use your browser's install menu. Exchange activity requires an internet connection. The service worker offers an offline screen and caches public assets.

## Development

Use Node 22 or newer. Run `npm ci`, copy `.env.example` to `.env.local`, and set the Supabase URL and publishable key. Run `npm run dev`, `npm test`, and `npm run build`.

Apply the SQL in `supabase/migrations` in order to a fresh Supabase project. Deploy the `register` and `catalog` Edge Functions with gateway JWT verification disabled. Registration is public and capped at 30 attempts per hour across the project. Catalog validates the caller through Supabase Auth. The registration function uses Supabase's server-provided service-role credential. Keep that credential out of the browser and Git.

On Vercel, use the Vite framework and set the two variables from `.env.example` for the production build. HTTPS is required for service workers. For deployment validation, run `node tests/production-smoke.mjs` with the two variables exported, then remove the disposable exchange and accounts it reports using the project administrator.

## SIMAN search

Product search uses SIMAN El Salvador's public storefront catalog. Stock and prices can change. The app provides external search links and manual wishlist entry when the catalog is unavailable.

## Verified account email

Registration requests verification after sign-in when the user supplied an email address. Users can
use the app immediately with their username. Open the verification link in
the same browser, or request a new link from **Cuenta** with the current password. The verified email becomes their login
identifier. The Supabase user ID and exchange memberships stay the same.
Changing a password requires a verified email.

Before enabling email delivery to participants, configure custom SMTP in
Supabase Auth, keep **Confirm email** enabled, and set the Site URL and exact
allowed redirect to `https://mi-santa-secreto.vercel.app/`. Disable **Secure
email change** so the first verification link goes only to the real mailbox.
The original synthetic username address cannot receive mail. The database
blocks replacing an already verified address and blocks password changes on
accounts without a verified, non-synthetic address. Store SMTP credentials
in Supabase Auth settings.

## Email verification receipt

Deploy `verification-receipt` with gateway JWT verification disabled. The function
validates the user token with Supabase Auth and sends only to the authenticated
account's verified address. Add `BREVO_RECEIPT_API_KEY` (a Brevo API key) and
`BREVO_RECEIPT_SENDER` (the verified Brevo sender address) as Supabase Edge Function
secrets. The receipt is optional and does not block verification or login.

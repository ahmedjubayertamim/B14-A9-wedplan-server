# WedPlan Server

Express 5 and Better Auth API for the WedPlan wedding-planning platform.

## Local development

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `CLIENT_URL`.
3. Install dependencies with `npm install`.
4. Start the development server with `npm run dev`.

The local API URL is `http://localhost:5000`; the default client URL is
`http://localhost:3000`.

## Initialize the first Admin

Set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in the server `.env`, then
run:

```powershell
npm run admin:init
```

The initializer uses Better Auth's internal adapter and configured password
hashing. It does not expose Admin creation through public registration. Running
it again with the same Admin email and password is safe; an existing non-Admin
account at that email is not promoted.

Never commit `.env` or share its values.

## Google OAuth

Google OAuth is optional for local email/password development. To enable it:

1. Open [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Create or select a project and configure the OAuth consent screen.
3. Create an OAuth client ID with application type **Web application**.
4. Add the server's Better Auth callback URL under **Authorized redirect URIs**:
   - Local: `http://localhost:5000/api/auth/callback/google`
   - Production: `<BETTER_AUTH_URL>/api/auth/callback/google` (for example,
     `https://api.example.com/api/auth/callback/google`)
5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server `.env`.

The `BETTER_AUTH_URL` must be the externally reachable base URL of this server.
The Google client ID and secret must either both be configured or both omitted.
Better Auth's `/api/auth/sign-in/social` endpoint starts Google sign-in. New
OAuth users receive a Customer role by default; an optional Customer/Vendor
selection is carried in Better Auth's server-controlled OAuth state. Existing
account roles are preserved. See the [official Better Auth Google provider
guide](https://better-auth.com/docs/authentication/google) for provider details.

## Authentication and profile endpoints

- Better Auth endpoints: `/api/auth/*`
- Current API profile: `GET /api/me` with a verified Bearer JWT
- Update name/image/vendor business name through Better Auth's existing
  `POST /api/auth/update-user` endpoint using the Better Auth session.
- Admin authorization diagnostic: `GET /api/admin/check`

## Service Management API

Public service browsing:

- `GET /api/services` supports `search`, `category`, `location`, `sort`
  (`price_asc`, `price_desc`, or `newest`), `page`, and `limit` (maximum 50).
- `GET /api/services/featured` returns up to six newest approved, active
  services; it does not create placeholder records.
- `GET /api/services/:id` requires a verified Bearer JWT. Customers can view
  available services; vendors can also view their own unavailable services.

Vendor operations require the Vendor role and verified identity:

- `GET /api/vendor/services`
- `POST /api/vendor/services`
- `PATCH /api/vendor/services/:id`
- `DELETE /api/vendor/services/:id`
- `PATCH /api/vendor/services/:id/availability`

New services start as Pending and active. Changes to service details return a
service to Pending review. Vendor and Admin deletes are soft deletes so service
IDs remain available to future booking references.

Admin moderation requires the Admin role:

- `GET /api/admin/services` supports status, availability, category, location,
  name search, sorting, and bounded pagination.
- `PATCH /api/admin/services/:id/status` accepts `Approved` or `Rejected`.
- `DELETE /api/admin/services/:id`

Only services that are both Approved and active consume a plan slot. Free
vendors are limited to three such services; Premium vendors need an unexpired
subscription. Admin approval and vendor reactivation use an atomic per-vendor
counter within a MongoDB transaction. Configure MongoDB as a replica set (as
with MongoDB Atlas) for these transactional operations.

## Verification commands

```powershell
npm run typecheck
npm run build
npm test
```

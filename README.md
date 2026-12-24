# WedPlan Server

Express 5 and Better Auth API for the WedPlan wedding-planning platform.

## Local development

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `CLIENT_URL`.
3. Install dependencies with `npm install`.
4. Start the development server with `npm run dev`.

The local API URL is `http://localhost:5000`; the default client URL is
`http://localhost:3000`.

## Vercel deployment

The API can run as a Vercel Node.js function. Deploy this directory as its own
Vercel project; `api/[...path].ts` adapts requests to the shared Express app.
The client project should proxy `/api/*` to this API project's HTTPS origin.
Set `CLIENT_URL` and `BETTER_AUTH_URL` to the public client origin so Better
Auth cookies and OAuth callbacks use the same origin as the browser.

Configure these production environment variables in the Vercel project settings
before deploying:

- `NODE_ENV=production`
- `CLIENT_URL` — public client HTTPS origin
- `BETTER_AUTH_URL` — same public client HTTPS origin
- `MONGODB_URI` — MongoDB Atlas URI for a replica-set deployment
- `MONGODB_DB_NAME`
- `BETTER_AUTH_SECRET` — a strong, independently generated secret

Optional integrations require their corresponding variables documented in
`.env.example`. Never copy local `.env` values into source control.

## Forgot Password and Reset Password

Password recovery uses the existing Better Auth email/password endpoints and
MongoDB collections (`user`, `account`, `session`, `verification`, `rateLimit`);
no password hashes are written manually.

- `POST /api/auth/request-password-reset` creates a single-use verification
  token with a 30-minute expiry (`resetPasswordTokenExpiresIn`), then sends a
  branded WedPlan email with a **Reset Password** button, instructions,
  expiration notice, and an unsolicited-request security warning. The callback
  URL is `${BETTER_AUTH_URL}/reset-password/:token?callbackURL=<CLIENT_URL>/reset-password`
  and Better Auth redirects valid tokens to the frontend `/reset-password?token=...`
  (and invalid/expired ones to `?error=INVALID_TOKEN`).
- `POST /api/auth/reset-password` enforces the shared password policy
  (8–128 characters, at least one uppercase and one lowercase letter) and
  consumes the token atomically. Better Auth hashes the new password and
  revokes all existing sessions (`revokeSessionsOnPasswordReset: true`).
- Both existing and unknown emails return the identical generic message to
  prevent account enumeration, including when no email provider is configured.
- Rate limiting is database-backed across serverless instances
  (`rateLimit` storage: `database`; max 5 reset requests per 15 minutes per IP).
- Roles, blocked status, and subscription privileges are never modified by a
  password reset. Blocked users still cannot create sessions or call protected
  APIs. Google-only accounts can adopt a password through the standard Better
  Auth reset flow while retaining their Google account and role.
- Reset tokens and URLs are never written to application logs.

### Email provider setup

Choose one provider (Resend is preferred on Vercel because it delivers over a
single HTTPS request instead of holding an SMTP socket open):

1. **Resend (recommended)** — verify your sending domain in Resend, then set
   both variables in the server environment (local `.env` or Vercel project
   settings, Production/Preview/Development as needed):
   - `RESEND_API_KEY` — your Resend API key
   - `RESEND_FROM_EMAIL` — verified sender address, e.g. `no-reply@yourdomain.com`
2. **SMTP fallback (optional)** — set all five variables together:
   - `SMTP_HOST` — e.g. `smtp.gmail.com`
   - `SMTP_PORT` — `465` (implicit TLS) or `587` (STARTTLS)
   - `SMTP_USER` — SMTP account username / Gmail address
   - `SMTP_PASS` — Gmail **App Password** (requires 2-Step Verification; never
     your account password)
   - `SMTP_FROM` — verified sender email address

When both are configured, Resend takes precedence. Environment validation
rejects partially configured provider groups. Never commit real credentials.
Gmail SMTP is not recommended for serverless production because concurrent
connections and handshake timeouts can cause intermittent failures; use a
transactional provider such as Resend or Postmark instead.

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

## Demo data seed

The repeatable demo seed creates six Vendor accounts, eight Customer accounts,
29 services across all six categories (21 Approved, including 18 active and
three inactive; five Pending; three Rejected), and 18 bookings across all
supported booking states. Free Vendors remain within the three-active-service
limit. It uses Better Auth
email registration and the existing Mongoose models. It never creates Admin
accounts or writes transaction records; successful Stripe transactions can
only come from verified webhook processing.

Run the read-only preflight first; this is also the default mode:

```powershell
npm run seed:demo -- --dry-run
```

The output contains the target database name, collection counts, conflicts,
and proposed insert counts. It does not print account details or secrets and
does not write to MongoDB.

Only run the write mode after explicitly approving the target database and
proposed counts. Set `DEMO_VENDOR_PASSWORD` and `DEMO_CUSTOMER_PASSWORD` to
passwords that meet the existing Better Auth rules, set
`DEMO_SEED_WRITE_APPROVED=YES`, and set `DEMO_SEED_EXPECTED_DATABASE` to the
exact `MONGODB_DB_NAME`, then run:

```powershell
npm run seed:demo -- --apply
```

If `NODE_ENV=production`, the script additionally requires
`DEMO_SEED_ALLOW_PRODUCTION_WRITES=YES`. Existing records are never overwritten;
unexpected records at reserved demo emails or deterministic seed IDs stop the
run. Seed accounts are never modified when they already exist. Service,
counter, and booking inserts run in a MongoDB transaction. Keep seed
credentials in a private environment and never commit them.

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
- Request a password-reset email with Better Auth's
  `POST /api/auth/request-password-reset`; the client redirects the single-use
  token to `/reset-password`.
- Complete a reset with Better Auth's `POST /api/auth/reset-password`.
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
- `GET /api/services/:id` is public for approved, active services. Unavailable
  services are not exposed through the public detail route.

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
- `POST /api/admin/services` publishes an approved, active service owned by
  WedPlan, or an approved Vendor service when `vendorId` is provided.
- `PATCH /api/admin/services/:id` edits service details.
- `PATCH /api/admin/services/:id/availability` activates or deactivates it.
- `PATCH /api/admin/services/:id/status` accepts `Approved` or `Rejected`.
- `DELETE /api/admin/services/:id`

Only services that are both Approved and active consume a plan slot. Free
vendors are limited to three such services; Premium vendors need an unexpired
subscription. Admin approval and vendor reactivation use an atomic per-vendor
counter within a MongoDB transaction. Configure MongoDB as a replica set (as
with MongoDB Atlas) for these transactional operations.

Authenticated image uploads use `POST /api/uploads/image`, accept JPG, PNG,
and WebP, and are limited to 4 MB to fit within the serverless request envelope.
Image hosting requires `IMGBB_API_KEY`.

## Booking Management API

Customer endpoints require a verified Bearer JWT and the Customer role:

- `POST /api/customer/bookings`
- `GET /api/customer/bookings` supports `status`, `page`, and `limit` (maximum
  50).
- `GET /api/customer/bookings/:id`
- `PATCH /api/customer/bookings/:id/cancel`

Create a booking with a date-only ISO calendar date:

```http
POST /api/customer/bookings
Authorization: Bearer <JWT>
Content-Type: application/json

{
  "serviceId": "<approved-service-object-id>",
  "eventDate": "2030-10-12",
  "eventLocation": "Dhaka",
  "message": "Please share your wedding photography availability."
}
```

The API derives `customerId` from the verified identity and `vendorId` from
the selected service. The response includes the booking, its `Pending` status,
and a service summary:

```json
{
  "success": true,
  "data": {
    "id": "<booking-object-id>",
    "serviceId": "<service-object-id>",
    "vendorId": "<better-auth-vendor-id>",
    "customerId": "<better-auth-customer-id>",
    "eventDate": "2030-10-12",
    "eventLocation": "Dhaka",
    "message": "Please share your wedding photography availability.",
    "status": "Pending",
    "service": {
      "id": "<service-object-id>",
      "serviceName": "Wedding Photography",
      "category": "Photography & Videography"
    }
  }
}
```

Vendor endpoints require a verified Bearer JWT and the Vendor role:

- `GET /api/vendor/bookings` supports `status`, `page`, and `limit`.
- `GET /api/vendor/bookings/:id`
- `PATCH /api/vendor/bookings/:id/accept`
- `PATCH /api/vendor/bookings/:id/reject`

Vendor booking views include the related service and customer name/image. They
do not expose customer email or other account credentials. Both customer and
vendor list responses include `items` and pagination metadata. A vendor detail
response includes:

```json
{
  "success": true,
  "data": {
    "id": "<booking-object-id>",
    "eventDate": "2030-10-12",
    "eventLocation": "Dhaka",
    "message": "Please share your wedding photography availability.",
    "status": "Pending",
    "customer": {
      "id": "<better-auth-customer-id>",
      "name": "Customer Name",
      "image": null
    },
    "service": {
      "id": "<service-object-id>",
      "serviceName": "Wedding Photography"
    }
  }
}
```

The only allowed state transitions are:

| From | To | Authorized actor |
|---|---|---|
| Pending | Accepted | Owner Vendor |
| Pending | Rejected | Owner Vendor |
| Pending | Cancelled | Booking Customer |

Accepted, Rejected, and Cancelled are terminal. Transitions use conditional
atomic updates, so concurrent decisions cannot both succeed. Customers can
read/cancel only their own bookings; Vendors can read/process only bookings
for their own service listings. Blocked accounts are rejected by the shared
authentication middleware.

`eventDate` must be a valid `YYYY-MM-DD` date and is stored at midnight UTC.
This date-only policy avoids client timezone offsets changing the booking day.
An active duplicate is a Pending or Accepted booking for the same customer,
service, and normalized event date. An application pre-check gives a clear
error, and a partial unique MongoDB index enforces the rule under concurrent
requests. Rejected and Cancelled records no longer occupy that unique key, so
the customer may request the same service/date again. Duplicate and conflicting
state requests return HTTP 409.

Bookings store the Service ObjectId and Better Auth customer/vendor IDs
directly; no second User collection is created. Services are soft-deleted, so
historical service references remain resolvable. A service becoming inactive,
rejected, or deleted blocks new bookings but does not silently alter existing
bookings: Pending requests remain Pending and may still be accepted or rejected
by their Vendor, while Accepted bookings remain Accepted.

Admin endpoints require a verified Bearer JWT and the Admin role:

- `GET /api/admin/bookings` supports status filtering and search.
- `PATCH /api/admin/bookings/:id/accept` and `/reject` respond only to bookings
  for WedPlan-owned services. Vendor-owned booking requests remain under the
  Vendor's control.

Booking integration tests use an isolated in-memory MongoDB replica set and
Better Auth's in-memory adapter. They do not connect to production data. Real
Atlas integration, Admin CLI verification against a dedicated test database,
and live Google OAuth callback testing remain pending.

## Admin User Management API

All endpoints require a verified Bearer JWT for a live, unblocked Admin
account:

- `GET /api/admin/users` lists users with `search`, `searchField` (`name` or
  `email`), `role` (`customer`, `vendor`, or `admin`), `blocked` (`true` or
  `false`), `page`, and `limit` filters. Page size is capped at 50 and page
  values at 100,000.
- `GET /api/admin/users/:id` returns a safe account summary.
- `PATCH /api/admin/users/:id/block` blocks or unblocks a Customer or Vendor.

Block an account:

```http
PATCH /api/admin/users/<better-auth-user-id>/block
Authorization: Bearer <JWT>
Content-Type: application/json

{ "blocked": true }
```

Set `blocked` to `false` to unblock. Listing and details return only identity,
role, blocked state, business name, subscription summary, and creation time;
password hashes, accounts, and sessions are never returned. Admin accounts
cannot be blocked or changed through this endpoint. Blocking updates the
Better Auth user record and revokes all existing Better Auth sessions. API
requests also check the live blocked state, so existing JWTs are rejected
immediately. A blocked Vendor's services cannot receive new booking requests;
existing bookings remain unchanged.

Example list response:

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "<better-auth-user-id>",
        "name": "Vendor Name",
        "email": "vendor@example.com",
        "image": null,
        "role": "vendor",
        "isBlocked": false,
        "businessName": "Example Studio",
        "subscriptionPlan": "free",
        "subscriptionExpiresAt": null,
        "createdAt": "2030-01-02T03:04:05.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 12,
      "total": 1,
      "pages": 1
    }
  }
}
```

User operations use Better Auth's existing user store and internal adapter;
WedPlan does not create a second user collection. Customer and Vendor identity
and role values are taken from the live database record, never from request
fields.

## Dashboard Statistics API

Each endpoint requires a verified Bearer JWT and its corresponding role:

- `GET /api/customer/dashboard/stats` — booking counts for the authenticated
  Customer by Pending, Accepted, Rejected, and Cancelled status.
- `GET /api/vendor/dashboard/stats` — the authenticated Vendor's non-deleted
  service counts by approval status and availability, booking counts by status,
  and subscription plan/expiration status.
- `GET /api/admin/dashboard/stats` — global user counts by role and blocked
  state, plus non-deleted service counts by approval status and availability.

Example Customer response:

```json
{
  "success": true,
  "data": {
    "bookings": {
      "total": 4,
      "pending": 1,
      "accepted": 1,
      "rejected": 1,
      "cancelled": 1
    }
  }
}
```

Customer and Vendor statistics are scoped only by the verified Better Auth user
ID; clients cannot request another account's totals. Vendor bookings include
historical records even when their service has been soft-deleted. Vendor
service totals exclude soft-deleted services, while `active`/`inactive`
describe the service availability flag independently of approval status.
`premiumActive` is true only when the stored plan is Premium and its expiration
date is in the future.

Admin statistics use Better Auth's existing user store and count only
non-deleted services. The Admin dashboard separately reads the total and
history from the protected `/api/admin/transactions` endpoint. Stripe
transactions are persisted only after verified webhook processing.

## Verification commands

```powershell
npm run typecheck
npm run build
npm test
```

Latest backend verification: `npm run typecheck`, `npm run build`, and
`npx tsx --test --test-concurrency=1 src/**/*.test.ts` passed; the test suite
reported 69 passing authentication, password reset, service, booking, Admin
user-management, dashboard, upload, Vercel-routing, and demo seed-data tests.
MongoDB tests use isolated in-memory
replica sets; they do not verify production Atlas writes, live email delivery,
or Stripe webhooks.

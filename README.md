# University Connection

A bilingual, mobile-first, target-based VCF community application built on Next.js, MongoDB Atlas, and Vercel. No Render backend is needed.

## Setup

1. Run `npm ci` and `npm test`.
2. Copy `.env.example` to `.env.local` and set the variables on the server only.
3. Generate `APP_SECRET` and `CRON_SECRET` separately using `openssl rand -hex 32`. Never commit secret values.
4. Set `ADMIN_EMAIL` and `ADMIN_PHONE` (international format). Generate a password hash by entering a unique, strong password through stdin: `node scripts/hash-password.mjs` (end input with Ctrl-D). Set its output as `ADMIN_PASSWORD_HASH`.
5. Set `DML_SMS_API_KEY` to a live Dml WhatsApp API key with the messages sending scope, and `DML_SMS_INSTANCE_ID` to a connected instance. The integration uses the documented https://www.dmlhosting.com/api/wa/v1/messages/send endpoint with Bearer authentication and an Idempotency-Key.
6. Run `npm run dev` or deploy the repo to Vercel with the environment variables. Set `PUBLIC_SITE_URL` to the canonical production domain (currently `https://vcf.dmlhosting.com`); redeploy after changing variables. Generated links and notification links use this domain; previously shared Vercel campaign-page links redirect to the configured custom domain.
7. Ensure MongoDB Atlas permits connectivity from the Vercel functions. Use a dedicated least-privilege database user and a restricted network policy where available.

## How it works

The admin signs in with email/password and WhatsApp verification, then creates independent campaigns, including while other campaigns are active. Each campaign receives a unique seven-character shareable URL (e.g. /c/K7m2QaB) shown automatically in a publish-success dialog with a copy button and retained in the admin dashboard after creation. Existing long campaign links continue to work. The public homepage displays only the newest active campaign (or the latest unexpired completion when none is active); direct campaign links display only their campaign and previous campaigns are not publicly listed. The admin chooses target (1–5,000), international country restrictions, contact suffix and file availability (1–365 days). Users enter their name and phone, explicitly consent to contact sharing, and verify via a six-digit WhatsApp OTP. Optional completion notifications are separate from contact-sharing consent.

Admins may edit or delete active and completed campaigns. Active targets cannot be below the current verified count; lowering the target to that count automatically completes the campaign and queues opted-in notifications. Unexpired completed targets can also be edited; raising the target above the verified roster reopens registration, preserves contacts, temporarily locks downloads and resets opted-in completion notifications. Expired campaign targets and downloads remain locked. Deletion permanently removes the campaign and its registered contacts and invalidates pending verification challenges. Previously downloaded files cannot be recalled. A non-destructive index migration retires the old global single-active-campaign constraint but retains the unique short-code index. Atomic MongoDB updates prevent duplicate phone numbers and target oversubscription. Only verified campaign members may download the VCF after the target is met and before expiration. All verified contacts are exported using the participant name followed by the campaign suffix (default University Connection), without sequence numbers. Existing UC defaults also export as University Connection. Users can remove their contact; previously downloaded copies cannot be recalled. OTPs are HMAC-protected and expire after five minutes. Sessions use hashed random tokens and HTTP-only cookies.

### Notification queue

Completion starts bounded background batches, automatically chaining through an authenticated Vercel endpoint. Vercel cron invokes /api/cron/maintenance daily, retries pending notifications using stable provider idempotency keys, and purges contact data after campaign expiration. Admin can initiate additional batches. The daily schedule retries delayed deliveries without a high-frequency scheduler. A failed continuation or provider rate limit can delay messages until the next maintenance run or admin retry. API responses only indicate provider acceptance, not delivery receipts. Cron requests require CRON_SECRET. No real OTP is sent until provider credentials are configured.

### Privacy

Do not publish participant data or unprotected VCF links. Review the included policy for the organization's applicable privacy requirements before launch. WhatsApp phone ownership is verified, not university affiliation.

## Commands

- `npm test` – core verification and VCF tests
- `npm run build` – production build
- `npm run start` – production server

### Group profile photos
Groups can optionally have an admin-uploaded JPG, PNG or WebP profile picture. Selected files (up to 10 MB) are resized in the browser before upload, then validated and re-encoded to a 512 px WebP on the server. Only a versioned group-specific image URL is returned in public and admin list data. Admins can replace or remove the image without changing the group's existing link, members or target. Older groups display a default icon. The existing campaign collection and API paths are kept for backwards compatibility; visible labels use Group.

# Accounts: domain, mailer, and the reset flow

Everything required to make password reset actually deliver, in the order that
avoids silent failure. Written for the case this project is in: Vercel hosting,
Supabase Auth, a custom domain, and **Resend** as the SMTP provider.

Nothing here is needed for the free product to work. Accounts only carry progress
between devices; a deployment with no mailer runs sign-up and login forever and
only loses password reset.

---

## 0. What actually depends on the mailer

| Flow | Needs the mailer? | Notes |
|---|---|---|
| Sign-up | **No** while `mailer_autoconfirm` is on | The account is confirmed immediately; no email is sent |
| Log in | No | Password only |
| **Password reset** | **Yes** | The link *is* the credential |
| Email change | Yes | Confirmation link |

So the mailer is a single-flow dependency, and that flow is the one that stops an
account being permanently lost. This is why it is worth the setup.

---

## 1. Register the domain first, then point the app at it

Order matters: Supabase's **Site URL** and **Redirect URLs** must match the origin
the app is served from, and the mailer's links are built from the Site URL.

1. Add the domain in Vercel → Project → Settings → Domains, and let it issue the
   certificate.
2. Set `NEXT_PUBLIC_SITE_URL` to the canonical origin, e.g.
   `https://dao.example.com` (no trailing slash).
3. Redeploy. `lib/site/meta.ts` resolves the base URL as
   `NEXT_PUBLIC_SITE_URL` → `VERCEL_PROJECT_PRODUCTION_URL` → `localhost:3000`,
   so canonical URLs, `sitemap.xml` and `metadataBase` follow automatically.
   Without the explicit variable the app still works on the custom domain — it
   reads Vercel's own production domain — but setting it makes the intent
   explicit and survives a host change.

**Auth redirects deliberately use `window.location.origin`, not `NEXT_PUBLIC_SITE_URL`.**
That is the origin the learner's browser is actually on, which is the origin the
PKCE verifier was stored against. A reset requested from a preview URL therefore
stays on that preview URL rather than jumping to production and losing the
verifier — but it also means **every origin you use must be allowlisted**, which
is the next section and the most common silent failure.

---

## 2. Supabase: Site URL and Redirect URLs

Authentication → URL Configuration.

- **Site URL**: `https://dao.example.com`
- **Redirect URLs**: one entry per origin that will be used.

```
https://dao.example.com/auth/callback
https://localhost:4321/auth/callback
https://*.vercel.app/auth/callback
```

The wildcard covers preview deployments. If you never request a reset from a
preview, leave it out — narrower is better.

### Why this fails silently

If an origin is missing, Supabase does **not** return an error. It drops
`redirectTo` when it builds the email and substitutes the Site URL. Verified
against this project: `/auth/v1/recover` answers `200` for an allowlisted origin,
an unlisted origin and `https://evil.example` alike, so the API gives no signal at
all. The learner then clicks a link that lands on a page which cannot accept the
token, and the only visible symptom is "the reset didn't work".

The app handles this honestly — `/auth/reset-password/confirm` says there is no
open session and offers a fresh link — but it cannot fix a dashboard setting.

---

## 3. Resend as the SMTP provider

1. Create a Resend account and **add the domain** (not just a sending address).
2. Resend shows the DNS records to add at your registrar. Add all of them and
   wait for verification. Typically:
   - `MX` on a subdomain it names (e.g. `send`), pointing at
     `feedback-smtp.<region>.amazonses.com`, priority 10
   - `TXT` `SPF` on that subdomain: `v=spf1 include:amazonses.com ~all`
   - `TXT` `DKIM` at `resend._domainkey`: the long `p=…` value Resend gives you
   - `TXT` `DMARC` at `_dmarc`: start with
     `v=DMARC1; p=none; rua=mailto:dmarc@yourdomain` and tighten later
3. Verify the domain in Resend. Sending from an unverified domain is rejected, and
   the rejection looks like a Supabase error rather than a DNS one.
4. Create an **API key** with send permission. This is the SMTP password.

### Supabase SMTP settings

Authentication → Emails → SMTP Settings. Use **custom SMTP**:

| Field | Value |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` (implicit TLS) or `587` (STARTTLS) |
| Username | `resend` |
| Password | the Resend API key (`re_…`) |
| Sender email | `noreply@dao.example.com` — **must** be on the verified domain |
| Sender name | `Dao` |

Then **turn `mailer_autoconfirm` off** if you want addresses confirmed. Keep it on
if you would rather sign-up stay instant; the two settings are independent of each
other and this project currently runs with it on.

Two things to get right:

- The **sender address must be on a domain verified in Resend**. A `gmail.com`
  sender is refused outright by Resend's policy, and the failure surfaces in
  Supabase as a generic email error.
- Resend's free tier allows 100 emails/day and 3,000/month. Supabase's built-in
  mailer is far more restrictive — a handful an hour **per project, not per
  learner** — which is the reason a shared reset link cannot rely on it.

---

## 4. Email templates that survive a domain change

Authentication → Emails → Templates. The app's callback accepts two shapes, and
the choice is a real trade-off rather than a preference.

### Recommended: `token_hash` (works cross-device)

```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset-password/confirm">
  Set a new password
</a>
```

`verifyOtp` consumes the token directly, with no PKCE verifier involved. This
**removes the browser binding**: a learner who asks for a reset on a laptop and
opens the mail on their phone still succeeds. It also survives a `redirectTo`
that was dropped, because the link is built from the Site URL.

### Alternative: PKCE (browser-bound, the `@supabase/ssr` default)

```html
<a href="{{ .SiteURL }}/auth/callback?next=/auth/reset-password/confirm">
  Set a new password
</a>
```

Supabase appends `?code=…`, which is exchanged against a verifier stored in the
requesting browser's cookies. Correct and slightly safer against a forwarded
email, but it fails if the link is opened anywhere else — including a different
browser profile on the same machine.

Use the same shape for **Confirm signup** (`type=signup`), and for
**Change email address** (`type=email_change`), so the whole account surface
behaves consistently.

The copy in the app does not assume either: it says the link expires and is
single-use, and the confirm page mentions the cross-device case as one
possibility rather than the rule.

---

## 5. Verify it, end to end

Because none of this is checkable from the outside, do it once, by hand.

1. Sign up with a real address you control.
2. Log out. Go to `/auth/login` → **Forgot password?**
3. Submit the address. The page says a link is on its way *if* the address has an
   account — deliberately worded so it reveals nothing either way.
4. Wait for the email. If it does not arrive within a few minutes:
   - Supabase → Authentication → **Logs** shows the send attempt and any SMTP
     rejection, with Resend's message.
   - Resend → **Emails** shows accepted, delivered, bounced or complained, and
     the reason.
5. Open the link. It should land on `/auth/reset-password/confirm` with the form
   rather than the "no open session" panel.
6. Set a new password. You are sent to `/dashboard` and other sessions are signed
   out.
7. Log in with the new password.

Step 5 is the one that catches an allowlist mistake. Step 4 is the one that
catches DNS.

### What is still unverified in this repository

The request half is exercised: a live call to `/auth/v1/recover` is accepted, and
the browser flow was walked through to the confirmation panel. **Delivery is not
verified**, and cannot be from here — it needs an inbox and a configured mailer.
Do not read a green build as evidence that mail arrives.

---

## 6. Checklist for the domain switch

Everything that has to change together, because a partial switch is the failure
mode that looks like a bug:

- [ ] Domain added in Vercel, certificate issued
- [ ] `NEXT_PUBLIC_SITE_URL` set to the new origin, redeployed
- [ ] Supabase **Site URL** updated
- [ ] Supabase **Redirect URLs** includes `<new-origin>/auth/callback`
- [ ] Domain verified in Resend; DNS records including DKIM and DMARC
- [ ] Sender address is on the verified domain
- [ ] Supabase custom SMTP configured with the Resend key
- [ ] Email templates use `{{ .SiteURL }}` and the chosen token shape
- [ ] A real reset walked through on the new domain
- [ ] Old domain redirects to the new one, if it was already in use
- [ ] `sitemap.xml` and canonical URLs show the new origin

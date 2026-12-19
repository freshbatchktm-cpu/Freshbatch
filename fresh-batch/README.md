# Fresh Batch — Complete Ordering Website & Owner Admin Dashboard

**Brand:** Fresh Batch — *Fresh Cravings. Freshly Made.*
**Location:** Baneshwor, Kathmandu, Nepal
**Domain:** `https://freshbatch.com.np`
**Phone / WhatsApp:** `984-6222765` · **Email:** `Freshbatchktm@gmail.com`
**Hours:** 11:00 AM – 8:00 PM (Daily)

A complete, production-ready food-ordering platform built with **HTML5, CSS3, Vanilla JavaScript, Google Sheets (database), Google Apps Script (backend/API), Google Drive (food photos), Gmail (order alerts)** and hosted on **Vercel**. No React, Next.js, or any framework — the owner manages everything (menu, prices, photos, coupons, settings) from the Admin Dashboard or directly in Google Sheets, **without touching code**.

---

## Table of Contents

1. [Features](#1-features)
2. [Architecture](#2-architecture)
3. [Project Structure](#3-project-structure)
4. [Prerequisites](#4-prerequisites)
5. [Step 1 — Google Sheets Database + Apps Script Backend](#step-1--google-sheets-database--apps-script-backend)
6. [Step 2 — Deploy to Vercel](#step-2--deploy-to-vercel)
7. [Step 3 — Connect freshbatch.com.np](#step-3--connect-freshbatchcomnp)
8. [Step 4 — Final Verification](#step-4--final-verification)
9. [Owner Admin Dashboard Guide](#owner-admin-dashboard-guide)
10. [Managing the Restaurant Without Code](#managing-the-restaurant-without-code)
11. [Coupon System Guide](#coupon-system-guide)
12. [Security Model](#security-model)
13. [Testing Checklist](#testing-checklist)
14. [Troubleshooting](#troubleshooting)

---

## 1. Features

### Customer Website (`index.html`)

- Hero section with **Order Now** CTA and trust badges
- **Dynamic menu** loaded live from Google Sheets (8 categories: Chicken Wraps, Veg Wraps, Chicken Sandwiches, Veg Sandwiches, Burgers & Snacks, Classic Fries, Loaded Fries, Combos)
- Search, Veg/Non-Veg filter, and category tabs
- Product cards with photos, descriptions, NPR prices, badges, and combo savings
- **Shopping cart** with quantity steppers, automatic subtotal/delivery/discount/total calculations, and cart persistence across visits
- **Coupon codes** applied in cart or checkout — validated **on the backend** (never trusts browser prices)
- **Checkout** with Delivery / Self-Pickup, name, phone, optional email (receipt), address, landmark, payment method, spice preference, and order notes
- **Order confirmation shown only after the backend confirms the database save**, with a unique Order ID (`FB-YYYYMMDD-XXXX`) and server-verified totals
- **Order tracking** — customers look up status with Order ID + phone number
- **WhatsApp contact** (floating button, contact section) and **cart-to-WhatsApp inquiry** (inquiries never auto-confirm orders)
- Live **store open/closed / ordering paused** banner driven from Settings
- About Us, Contact, business hours, delivery & pickup policies, Google Maps directions
- SEO: meta tags, Open Graph, JSON-LD `FastFoodRestaurant` structured data, `robots.txt`, `sitemap.xml`
- Mobile-first responsive design with sticky header, sticky cart bar, and bottom-sheet cart drawer

### Owner Admin Dashboard (`admin.html` — unlinked, `noindex`)

- **Secure owner login/logout** — server-side sessions via HttpOnly cookies (never localStorage)
- **Dashboard overview** — today's orders/sales, active kitchen orders, unpaid orders, all-time totals, catalog counts
- **Instant kitchen controls** — one-click Store Open/Closed, Online Ordering, Delivery, and Pickup toggles (applies immediately to the live site)
- **Orders & Payments** — search/filter orders, inspect full details (items, address, history), update Order Status (`New → Confirmed → Preparing → Ready → Out for Delivery → Completed / Cancelled`) and Payment Status (`Unpaid / Partially Paid / Paid / Refunded`) with amount, transaction ref, and notes; one-click WhatsApp reply to the customer
- **Menu & Photos** — add/edit/disable products, change prices, descriptions, badges, categories, display order; **upload/replace food photos straight to Google Drive** (magic-byte validated JPEG/PNG/WebP)
- **Categories** — add/edit/reorder/hide menu categories
- **Coupons** — create percentage or fixed discounts with min order, max cap, start/expiry dates, usage limits, and activate/deactivate toggles
- **Settings** — edit business name, tagline, phone, WhatsApp, email, address, hours, maps/review/social links, delivery charge, free-delivery minimum, payment methods, banners, and email notification toggles
- **Activity Log** — audit trail of logins, order updates, product/coupon/settings changes
- **Change owner password** (revokes all sessions)

---

## 2. Architecture

```text
Customer Browser (freshbatch.com.np)      Owner Browser (freshbatch.com.np/admin)
        │                                        │
        │  same-origin fetch('/api/gas?...')     │  HttpOnly cookie session (fb_admin_sid)
        ▼                                        ▼
┌─────────────────────────────────────────────────────────┐
│  Vercel Serverless Proxy  (api/gas.js — zero deps)      │
│  • Same-origin: no CORS problems                        │
│  • Origin + X-FB-Request CSRF checks                    │
│  • Action allowlist, payload size limits                │
│  • Injects FB_PROXY_SECRET + real client IP             │
│  • Sets/reads HttpOnly Secure session cookie            │
└─────────────────────────────────────────────────────────┘
                        │  POST JSON (text/plain) + secret
                        ▼
┌─────────────────────────────────────────────────────────┐
│  Google Apps Script Web App  (apps-script/*.gs)         │
│  • Verifies proxy secret (fail-closed once configured)  │
│  • Validates owner session server-side (SHA-256 hashed) │
│  • Recalculates ALL prices, delivery fees, coupons      │
│  • LockService-serialized writes, idempotency keys      │
│  • Gmail order alerts (MailApp), Drive image uploads    │
└─────────────────────────────────────────────────────────┘
     │                │              │            │
     ▼                ▼              ▼            ▼
Google Sheets    Google Drive    Gmail/MailApp   Script Properties
(8-sheet DB)     (food photos)   (order email)   (owner hash, secret, sessions)
```

**Why the Vercel proxy?** Apps Script Web Apps do not support CORS preflight or custom auth headers, and they 302-redirect every response. Browser-to-Apps-Script calls are therefore unreliable for real checkout flows. The same-origin proxy eliminates CORS entirely, hides all secrets server-side, and enables true HttpOnly-cookie admin sessions.

---

## 3. Project Structure

```text
fresh-batch/
├── index.html                  ← Customer storefront
├── admin.html                  ← Owner dashboard (unlinked, noindex)
├── vercel.json                 ← Security headers, cleanUrls, caching
├── robots.txt                  ← Allows storefront, blocks /admin & /api
├── sitemap.xml
├── images/                     ← Food photography (replace with your real photos)
│   ├── hero-spread.jpg
│   ├── chicken-wrap.jpg
│   ├── veg-wrap.jpg
│   ├── sandwich.jpg
│   ├── zinger-burger.jpg
│   └── loaded-fries.jpg
├── css/
│   ├── style.css               ← Storefront design system (brand colors)
│   └── admin.css               ← Dashboard design system
├── js/
│   ├── config.js               ← Public config + fallback catalog (no secrets)
│   ├── api.js                  ← Shared API client & utilities
│   ├── menu.js                 ← Live menu sync + rendering
│   ├── cart.js                 ← Cart, coupons, WhatsApp inquiry
│   ├── checkout.js             ← Checkout, order save, tracking
│   ├── main.js                 ← Storefront bootstrapper
│   ├── auth.js                 ← Admin login/session controller
│   └── admin.js                ← Dashboard features controller
├── api/
│   └── gas.js                  ← Vercel Serverless proxy (Node 18+ runtime)
├── apps-script/                ← Paste these into the Google Sheet's Apps Script
│   ├── Code.gs                 ← doGet/doPost API router
│   ├── Config.gs               ← Timezone, schemas, enums, seed data
│   ├── Setup.gs                ← setupFreshBatchDatabase, owner & secret config
│   ├── Database.gs             ← Header-mapped CRUD + LockService
│   ├── Menu.gs                 ← Public menu + admin products/categories/settings
│   ├── Orders.gs               ← Server-priced ordering, tracking, dashboard
│   ├── Coupons.gs              ← Backend coupon engine + admin CRUD
│   ├── Payments.gs             ← Payment records & status updates
│   ├── Upload.gs               ← Drive image uploads (magic-byte validated)
│   ├── Notifications.gs        ← Gmail order alerts
│   ├── Auth.gs                 ← Owner auth & session engine
│   ├── Security.gs             ← Sanitization, hashing, rate limits, audit log
│   └── Tests.gs                ← runPhase1SelfTests() self-test suite
└── tests/
    ├── phase1-verify.mjs       ← Proxy/security automated tests (Node 18+)
    └── verify-frontend.mjs     ← Syntax + HTML/JS ID parity checker (Node 18+)
```

---

## 4. Prerequisites

- A **Google account** (for Sheets, Apps Script, Drive, Gmail)
- A **Vercel account** (free Hobby plan is enough) — [vercel.com](https://vercel.com)
- **Node.js 18+** installed locally (optional, only to run the included automated tests)
- Your domain `freshbatch.com.np` already registered (DNS access needed)

---

## Step 1 — Google Sheets Database + Apps Script Backend

> **Tip:** Practice on a scratch copy of the Sheet first. This setup never overwrites existing rows, so it is safe to re-run.

### 1.1 Create the Sheet & paste the backend

1. Go to [sheets.google.com](https://sheets.google.com) → **Blank spreadsheet** → name it **`Fresh Batch DB`**.
2. Menu: **Extensions → Apps Script**.
3. In the Apps Script editor, create **13 script files** with these exact names and paste the matching file contents from the `apps-script/` folder of this project:

   `Code.gs` · `Config.gs` · `Setup.gs` · `Database.gs` · `Menu.gs` · `Orders.gs` · `Coupons.gs` · `Payments.gs` · `Upload.gs` · `Notifications.gs` · `Auth.gs` · `Security.gs` · `Tests.gs`

   *(Use the `+` button next to **Files** → **Script** for each one. `Code.gs` already exists — just replace its contents.)*
4. Press **Ctrl+S** to save everything.

### 1.2 Build the 8-sheet database

1. In the toolbar dropdown (next to **Debug**), select **`setupFreshBatchDatabase`** → click **Run**.
2. Approve the authorization prompts (Sheets, Drive, Gmail, external connect). *If Google shows "Google hasn't verified this app", choose **Advanced → Go to … (unsafe)** — this is your own private script.*
3. When it finishes, the Sheet now contains 8 formatted tabs:
   `Categories` (8 rows), `Products` (21 items), `Orders`, `Order_Items`, `Payments`, `Coupons`, `Settings` (30 keys), `Activity_Log`.
4. Re-running `setupFreshBatchDatabase()` at any time only **adds missing tabs** — it never touches your data.

### 1.3 Create the single Owner account (Version 1)

1. Select **`configureOwnerAccount`** in the dropdown and click **Run** — it will complain it needs arguments. Instead, temporarily add a tiny runner function at the bottom of `Setup.gs`:

   ```javascript
   function _runOnceCreateOwner() {
     configureOwnerAccount("owner", "YOUR_STRONG_PASSWORD_HERE", "Freshbatchktm@gmail.com");
   }
   ```

2. Select **`_runOnceCreateOwner`** → **Run**.
3. **Immediately delete the runner function (your plain password must never stay in the code) and press Ctrl+S.**

   The password is stored only as a salted, 5,000-round HMAC-SHA256 hash inside **Script Properties** — never in any sheet or frontend file.

### 1.4 Generate the proxy secret

1. Select **`configureProxySecret`** → **Run**.
2. Check **Execution log** — copy the long value starting with `fbps_…`.
   **You will paste this into Vercel as `FB_PROXY_SECRET` in Step 2.**

### 1.5 Deploy the Web App

1. Apps Script: **Deploy → New deployment → ⚙ Select type → Web app**.
2. Description: `Fresh Batch API v1`
3. **Execute as:** `Me`  ·  **Who has access:** `Anyone`
4. Click **Deploy** and copy the **Web app URL** ending in `/exec`.
   **You will paste this into Vercel as `APPS_SCRIPT_URL` in Step 2.**

> ⚠️ Every time you later edit Apps Script code, you must **Deploy → Manage deployments → ✏ Edit → New version → Deploy**, then keep using the same URL.

### 1.6 Run the built-in self-tests

Select **`runPhase1SelfTests`** → **Run** → open **Execution log**. All 16 assertions should pass (schema, timezone, sanitization, hashing, auth gating, image validation). You can also run **`verifyDatabaseHealth`** anytime for a status snapshot.

---

## Step 2 — Deploy to Vercel

### 2.1 Import the project

1. Push the `fresh-batch/` folder to a **GitHub** repository (or use Vercel's direct upload / `vercel` CLI).
2. [vercel.com](https://vercel.com) → **Add New → Project** → import the repo.
3. Framework Preset: **Other** (static — no build command, no output dir override needed).
4. **Before the first deploy**, open **Environment Variables** and add:

   | Name | Value | Required |
   |---|---|---|
   | `APPS_SCRIPT_URL` | Your Apps Script Web App `/exec` URL from Step 1.5 | ✅ |
   | `FB_PROXY_SECRET` | The `fbps_…` secret from Step 1.4 | ✅ |
   | `ALLOWED_ORIGINS` | `https://freshbatch.com.np,https://www.freshbatch.com.np` | Optional (this is the default) |
   | `ALLOW_LOCAL_DEV` | `true` — **only** while testing locally with `vercel dev`; never in production | Optional |

5. Click **Deploy**.

### 2.2 Verify the API link

Open `https://<your-project>.vercel.app/api/gas?action=health` — you should see JSON like:

```json
{"ok":true,"data":{"ok":true,"timezone":"Asia/Kathmandu","ownerConfigured":true,"proxySecretConfigured":true,...}}
```

Then open the storefront on the Vercel URL — the menu, cart, and checkout should work end-to-end (test order appears in the `Orders` sheet and an email arrives).

> **Local testing (optional):** run `npx vercel dev`, set `ALLOW_LOCAL_DEV=true` in `.env`, then run `node tests/phase1-verify.mjs` and `node tests/verify-frontend.mjs` from the project folder.

---

## Step 3 — Connect freshbatch.com.np

1. Vercel Project → **Settings → Domains → Add** → enter `freshbatch.com.np` and `www.freshbatch.com.np`.
2. Set **`freshbatch.com.np`** as the **Primary Domain** (the `www` and `.vercel.app` URLs 301-redirect to it).
3. At your domain registrar (or Vercel DNS if you moved nameservers), add the records Vercel displays:
   - Apex `A` record → `76.76.21.21`
   - `www` `CNAME` → `cname.vercel-dns.com`
   *(Use exactly what the Vercel Domains page shows you.)*
4. Wait for DNS propagation (minutes to a few hours) and for the certificate to issue.
5. Google Search Console: add property `https://freshbatch.com.np`, verify (DNS TXT or the `<meta>` placeholder in `index.html`), then submit `https://freshbatch.com.np/sitemap.xml`.

---

## Step 4 — Final Verification

- [ ] `https://freshbatch.com.np` loads with the menu, photos, and prices
- [ ] `…/api/gas?action=health` returns `ok:true` with `ownerConfigured:true`
- [ ] `…/api/gas?action=bootstrap` returns categories/products/public settings (no private keys)
- [ ] Place a **real test order** → confirmation screen shows an `FB-YYYYMMDD-XXXX` ID **only after** "Saving Order to Kitchen…" succeeds; the row appears in `Orders` + `Order_Items` + `Payments`; you receive the Gmail alert
- [ ] Duplicate-submitting the same checkout (double-click/back-button) does **not** create two orders (`duplicatePrevented` confirmation)
- [ ] Coupon created in admin applies the correct discount; expired/min-order/limit violations are rejected **by the backend**
- [ ] `https://freshbatch.com.np/admin` loads the sign-in screen (no public link anywhere), wrong password is rejected, 5 wrong attempts lock 15 minutes
- [ ] Store toggle OFF → storefront shows the closed banner and checkout is blocked server-side too
- [ ] Tracking an order with Order ID + phone shows the status timeline
- [ ] `/admin` is absent from `robots.txt` allowances and returns `X-Robots-Tag: noindex` (vercel.json)

---

## Owner Admin Dashboard Guide

Open **`https://freshbatch.com.np/admin`** (bookmark it — it is intentionally unlinked and unindexed) and sign in with the owner username/password from Step 1.3.

| Tab | What you can do |
|---|---|
| **📊 Overview** | Live KPIs; one-click **Store Open/Closed**, **Online Ordering**, **Delivery**, **Pickup** toggles; latest 8 orders |
| **📦 Orders & Payments** | Search (ID/name/phone/address/coupon), filter by order or payment status, open any order: full customer details, items, totals, **status history**, update Order Status (+note), update Payment (status, method, amount paid, transaction ref, notes), WhatsApp the customer in one click |
| **🌯 Menu & Photos** | Add/edit products (name, SKU, category, price, original/combo price, description, badge, veg flag, featured, display order), **enable/disable (sold out)** items, **upload/replace photos to Google Drive**, add/edit/reorder/hide categories |
| **🏷️ Coupons** | Create/edit % or NPR-fixed coupons with min order, max cap, date window, usage limit; activate/deactivate |
| **⚙️ Settings & Logs** | Edit every business setting (contact, hours, social links, delivery charge & free-delivery threshold, payment methods, banners, email notification toggles); **change owner password**; review the Activity Log |

**Recommended daily flow:** Overview → check new orders → Orders tab: confirm → preparing → ready/delivered → mark **Paid** when cash/eSewa arrives.

---

## Managing the Restaurant Without Code

Everything the dashboard does is stored in Google Sheets, so you can also edit directly:

- **Prices / descriptions / badges / order** → `Products` sheet (edit the cell; the site updates on next page load — menu is cached ~15 seconds)
- **Sold out** → set `Available` to `FALSE`
- **New category** → add a row in `Categories` (or use the dashboard so IDs stay consistent)
- **Delivery charge / free-delivery minimum / hours / WhatsApp number / social links** → `Settings` sheet values
- **Photos** → upload via the dashboard (auto-hosted on Drive), or paste any public `https://` image URL into `Image_URL`
- **Coupons** → manage via the dashboard (usage counting and validation are backend-controlled)

**Keep the Google Sheet private ("Restricted")** — only you should see customer phone numbers. The Web App executes as *you*, so the public site can still read/write through it.

---

## Coupon System Guide

Create coupons in **Admin → Coupons**:

| Field | Meaning |
|---|---|
| Code | Uppercase A–Z/0-9, shown at checkout |
| Discount Type | `PERCENTAGE` (e.g. 15 = 15% off) or `FIXED` (NPR amount) |
| Discount Value | The % or NPR amount |
| Min Order | Minimum **subtotal** required |
| Max Cap | Largest possible discount (0 = uncapped) |
| Start / Expiry | Evaluated in **Asia/Kathmandu** dates |
| Usage Limit | Max total redemptions (0 = unlimited) |
| Active | Instant on/off |

Validation (active window, limits, minimum, caps) runs **on Apps Script** at coupon-check and again at order creation; `Used_Count` increments atomically with each successful order. The browser never decides discounts.

---

## Security Model

- **No secrets in the frontend.** `js/*.js` contains zero passwords, tokens, or backend URLs. `APPS_SCRIPT_URL` and `FB_PROXY_SECRET` live only in Vercel env vars; the owner password hash, session records, and Drive folder ID live only in Apps Script **Script Properties**.
- **Admin auth is server-side.** The session token is a 256-bit random value stored in an **HttpOnly, Secure, SameSite=Lax cookie** — JavaScript and localStorage never touch it. Every admin API call re-validates the token (hashed, dual-stored in cache + properties) with 8-hour absolute / 2-hour idle expiry, plus brute-force lockout (5 tries → 15 min).
- **Hiding `/admin` is not the security** — it's just tidiness (`noindex`, `robots.txt`, unlinked). All admin operations require the server-validated session; the API ignores client-supplied tokens/roles entirely.
- **Backend-priced orders.** Product IDs and quantities are the only cart inputs trusted; prices, delivery fees, coupon discounts, and totals are recalculated from Google Sheets. Store-closed, delivery-disabled, and sold-out items are enforced server-side.
- **Input hardening.** HTML/script stripping, Sheets formula-injection neutralization (`=`/`+`/`-`/`@` prefixes), Nepal phone/email/URL validation, rate limiting on orders and logins, idempotency keys against double submission, payload size caps, and strict Origin + custom-header CSRF checks on the proxy.
- **Uploads** are admin-only, restricted to JPEG/PNG/WebP, magic-byte verified (a fake `.jpg` containing HTML/JS is rejected), size-capped, and old images are archived (not deleted).
- **Audit trail.** Logins, password changes, and every admin mutation are recorded in `Activity_Log` with actor and hashed IP.

---

## Testing Checklist

### Included automated tests (Node.js 18+)

```bash
node tests/phase1-verify.mjs     # Proxy security & config tests
node tests/verify-frontend.mjs   # JS syntax + HTML/JS element-ID parity + API action parity
```

Both should print all-PASS summaries.

### In the browser (after deploying)

1. Browse menu, search, veg filter, category tabs
2. Add items → cart drawer totals update → reload page → cart persists
3. Apply a valid coupon → discount row appears; try a fake code → clean error
4. Checkout: delivery vs pickup toggles address fields correctly; invalid phone is rejected
5. Submit order → confirmation **with Order ID** → Sheets rows + Gmail alert
6. Track the order with ID + phone
7. WhatsApp inquiry button opens a pre-filled chat (not a confirmed order)
8. Admin: login → all 5 tabs load → update an order status → toggle store closed → verify storefront blocks ordering → toggle back
9. Admin: edit a price → storefront reflects it within ~15s
10. Mobile: sticky cart bar, drawer, modals all usable at 360px width

---

## Troubleshooting

| Symptom | Cause → Fix |
|---|---|
| `/api/gas?action=health` returns `CONFIG_ERROR` | `APPS_SCRIPT_URL` env var missing/wrong in Vercel → re-set it (must end in `/exec`), redeploy |
| API returns `FORBIDDEN` on every POST | `FB_PROXY_SECRET` mismatch → re-run `configureProxySecret`, copy the new value to Vercel, redeploy |
| HTML (not JSON) from `/exec` in browser | Web App not deployed with **Access: Anyone** → re-check deployment settings |
| Menu always shows fallback prices | Apps Script code updated but not redeployed (**Manage deployments → New version**) |
| Order saves but no email | Check `MailApp.getRemainingDailyQuota()` in `verifyDatabaseHealth`; Gmail free quota ≈ 100/day (Workspace ≈ 1,500/day). Order still saves — email is non-blocking |
| Image upload fails | File > 5 MB or not JPEG/PNG/WebP (magic bytes enforced); confirm Drive permission granted during authorization |
| `Too many login attempts` | Wait 15 minutes (brute-force protection) or run `FBSecurity.resetRateLimit("login_user_<iphash>")` from the editor |
| Storefront shows closed banner unexpectedly | Settings `Store_Open`/`Online_Ordering_Enabled` is FALSE → toggle in Admin → Overview |
| Coupon "reached usage limit" | `Used_Count` hit `Usage_Limit` — raise the limit or create a new coupon |
| Checkout says "One of the selected items is no longer on the menu" | Cart held an item that was deleted/disabled → customer refreshes cart; consider keeping products disabled instead of deleting rows |

---

## Notes

- **Images:** the bundled photos are placeholders — replace files in `images/` (same names) or upload real kitchen photos via the dashboard for authentic branding.
- **Delivery fees:** `Delivery_Charge = 0` means "ride-sharing fare applies, collected on delivery" — the storefront communicates this; set a flat NPR amount if you prefer fixed fees, and `Free_Delivery_Min` for free-delivery thresholds.
- **Payments:** Version 1 records payments manually (COD/eSewa/Khalti/Fonepay/bank). Payment gateway *redirects* (eSewa/Khalti checkout APIs) can be added later without changing the schema.
- **Timezone:** every timestamp and coupon date is computed in `Asia/Kathmandu`.

© 2026 Fresh Batch · Baneshwor, Kathmandu — Fresh Cravings. Freshly Made.

# RefineCalc Pro — Internal Refinery & Transport Price Calculator

An enterprise price calculation and logistics optimization engine for industrial petroleum/chemical distribution.

## Formula Implementation:
- **Our Price** = `Basic Price − Refinery Discount` (the discount the refinery gives us, from the price list)
- **Customer Rate** (before GST) = `Our Price + Margin − Customer Discount + Transport Freight Cost` (+ credit cost if an interest rate is set)
- **Customer Rate with GST** = `Customer Rate × (1 + GST%)` (18% by default, Settings)
- **Total Order Value** = `Customer Rate with GST × Order Quantity (MT)`

Margin and Customer Discount are typed on the calculator (empty = none) and are added on **our price**.

## Deployment Guide (GitHub + Neon + Render):

### Step 1: Set up Neon Database
1. Go to [Neon.tech](https://neon.tech) and create a free PostgreSQL project.
2. Open the **SQL Editor** in your Neon dashboard.
3. Paste and execute the contents of `schema.sql`.
4. Copy your PostgreSQL connection string (`postgresql://user:pass@ep-xxxx.neon.tech/neondb?sslmode=require`).

### Step 2: Push to GitHub
1. Create a new GitHub repository (e.g. `refinecalc-app`).
2. Commit all files in this project:
   ```bash
   git init
   git add .
   git commit -m "Initial commit for RefineCalc internal app"
   git remote add origin <your-repo-url>
   git push -u origin main
   ```

### Step 3: Deploy on Render
1. Go to [Render.com](https://render.com) and click **New + > Web Service**.
2. Connect your GitHub repository.
3. Settings:
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
4. Under **Environment Variables**, add:
   - `DATABASE_URL`: *(Your Neon Connection String)*
   - `PORT`: `10000`
5. Click **Create Web Service**. Your live URL will be ready in 1-2 minutes!

## Customers, emailed quotations and history (version 3)

New menu group **Customers & Quotations**: Customer Master, Create & Email Quotation, Quotation History, Rate History / Analysis, and (admin only) Activity Logs under the admin section. Your calculator, price lists and the old "Saved Quotes Log" work exactly as before.

**Needs:** the Neon database (`DATABASE_URL`). The new tables are created automatically on the first start; you do not run any SQL. Without the database the old app works as before and the new screens say "needs the database".

### Each person's own sending Gmail (inside the app — recommended)

> **Version 4.3:** this is now one company setup for the Admin: **Settings → Email & images** (Gmail + App Password, Cloudinary). The table below describes the older per-person version.
>
> **Version 4.3.1 — Render free plan:** Render's free web services block SMTP, so a Gmail App Password times out (ETIMEDOUT) there. Choose **Gmail via Google Script** (sends from your Gmail over HTTPS; the page shows the script and the 4 setup steps) or **Brevo** (API key) in Settings → Email & images, or put the service on a paid Render instance.

Every signed-in person opens **⚙️ Email & Images** (the ⚙️ button in the header, or the panel at the top of the User & Admin page) and saves their own setup:

| Field | What it is |
|---|---|
| Your Gmail address | the address that person's quotations should come from |
| Google App Password | 16 letters from Google (Security → 2-Step Verification → App passwords). The normal password will not work |
| Cloud name / API key / API secret | optional — that person's Cloudinary account, for the quotation image link |

So each salesperson emails from **their own** mailbox and the customer sees that person's address, instead of everybody sharing one company login. The App Password and the Cloudinary secret are encrypted before they are stored (AES-256-GCM, with a key derived from `SESSION_SECRET`, or from the database address when that is not set) and are never sent back to any browser — the screen only reports which fields are saved. Leave a password or secret blank to keep the one already saved.

- The User & Admin page shows **✉️ Own Gmail** on each account that has saved one and **✉️ Not set up** on the rest, so the Admin can see who still has to do it.
- A person who has not saved one falls back to the server's `GMAIL_USER` / `GMAIL_APP_PASSWORD` (or Brevo / Resend), so nothing breaks while the team is being set up. Invite and password emails go out from the Admin's own Gmail when they have saved one.
- **Remove saved setup** puts that person back on the shared server account.

### Turn on the shared sending account (optional, used as the fallback)

Sending is **off** until all of this is set, so nothing can be emailed by accident.

**Gmail (the company's own address).** Turn on 2-Step Verification on that Google account, then open **Security → App passwords** and create one for "Mail". In Render > Environment add:

| Variable | What it is |
|---|---|
| `GMAIL_USER` | the sending Gmail address, for example `quotes@yourcompany.com` |
| `GMAIL_APP_PASSWORD` | the 16-character App Password from Google. It lives only on the server; the web page never sees it |
| `EMAIL_FROM_NAME` | optional, the name customers see, for example `Goverdhan Energy & Petrochemicals` |

Gmail is picked automatically once those two are set (or name it with `EMAIL_PROVIDER=gmail`). The customer's reply goes back to that same Gmail address unless `EMAIL_REPLY_TO` says otherwise. A Google **App Password** is required — the normal Gmail password will not work.

**Or an email service (Brevo / Resend).** Make a free account, add and verify the address you want quotations to come *from*, and create an **API key**. In Render > Environment add:

| Variable | What it is |
|---|---|
| `EMAIL_PROVIDER` | `brevo` or `resend` |
| `EMAIL_API_KEY` | the API key from step 1. It lives only on the server; the web page never sees it |
| `EMAIL_FROM_ADDRESS` | the verified sender address, for example `quotes@yourcompany.com` |
| `EMAIL_FROM_NAME` | optional, the name customers see, for example `Goverdhan Energy & Petrochemicals` |
| `EMAIL_REPLY_TO` | optional, where customer replies should go |
| `EMAIL_BCC` | optional, an internal address that gets a hidden copy of every quotation |
| `EMAIL_MAX_PER_HOUR` | optional safety limit, default `60` |
| `SITE_PASSWORD` | **required for sending** (see the optional settings below). Without it anyone who finds the web address could send email from your address, so the server refuses |
| `APP_TIMEZONE_OFFSET` | optional, default `+05:30`; decides the year in `QT-2026-00001` and "this month" |

3. Save, let Render redeploy, then send **one test quotation to yourself** before using it with customers.

Tip: a company-domain sender (with the service's SPF/DKIM setup) reaches inboxes far more reliably than a free Gmail/Yahoo address.

### Turn on the quotation image (Cloudinary)

Every quotation can be emailed as a **PNG picture** instead of (or as well as) the PDF. The picture is attached to the email and also hosted on Cloudinary, so the same image can be opened from a link — handy for forwarding on WhatsApp.

1. Make a free account at cloudinary.com and open **Dashboard** for your cloud.
2. In Render > Environment add:

| Variable | What it is |
|---|---|
| `CLOUDINARY_CLOUD_NAME` | the "Cloud name" on the Cloudinary dashboard |
| `CLOUDINARY_API_KEY` | the API key on the same page |
| `CLOUDINARY_API_SECRET` | the API secret on the same page. It lives only on the server |
| `CLOUDINARY_FOLDER` | optional, the folder the images are kept in, default `quotations` |

3. Save and redeploy. On the send screen the box **"Attach the quotation as an image (PNG), hosted on Cloudinary"** is ticked by default; the confirmation shows the image's link. If Cloudinary is not set up (or a upload fails), the email still goes out with the image attached and the send screen says the link could not be made.

### How to use it

1. **Customer Master**: add each customer once (name/company, contact person, mobile, email, billing address, city, state, GST, type, notes). The app warns before you create a customer that looks like one you already have, and refuses a GST number that exists already.
2. **Create & Email Quotation**: in the calculator, click *Pick customer* (or *New*), then calculate as usual. A panel shows the **best 3 refineries**; click *Review & email*. Tick or untick refineries (up to 5), edit subject and message, check the exact preview, then press *Send* and confirm. Nothing is ever sent without that second confirmation.
3. **Quotation History**: every quotation with its number, customer, refineries and exact rates, sent date/time, who sent it, status (Draft / Sent / Failed / Revised) and the saved email copy. Use *Resend*, *Revise* (makes a new numbered quotation and marks the old one Revised) or *PDF*.
4. **Customer profile** (open a customer): full timeline with filters for date, product, refinery, employee and status, and internal remarks per quotation.
5. **Rate History / Analysis**: pick a customer and product to see lowest / highest / latest rates, changes since the last quotation, and a chart. Reference only; it never changes how prices are calculated.
6. **Activity Logs** (admin): who created, edited, emailed or revised what. Entries cannot be changed or deleted from the app.

## Uploading a price list (Excel, CSV, PDF or a picture)

Master File → **Upload file** (or drag a file onto the rates box). Accepted: `.xlsx`, `.xls`, `.csv`, `.tsv`, `.txt`, `.pdf`, and pictures (`.png`, `.jpg`, `.webp`, `.bmp`, `.gif`). You get the **Check these prices** screen first, showing **Basic | Refinery discount | Our price**; nothing is saved until you click **Save these rates**. Admin only.

- **The discount must be in the file**: a *Discount* column, or a *Net price* column (the app works out Basic − Net). If neither is found, the amber note says so and our price equals the basic price.
- PDFs with real text (saved from Excel or Word) are read by layout. Scanned PDFs and pictures are read with text recognition (OCR); this needs an internet connection the first time (the reader is loaded from jsDelivr, or from `public/vendor/tesseract/tesseract.min.js` if you add it) and can misread digits, so compare the preview with the original.
- The reader files for PDFs are in `public/vendor/pdfjs/`. Commit that folder to GitHub with the rest of the app.
- **Calculator inputs:** Margin (added) and Customer Discount (taken off) are two separate optional cards. Credit days: empty = the default, 0 or the **Cash** button = a cash sale (no credit cost).
- **Manual price entry** lists each product once with all its refineries under it.
- **Several dates in one sheet** (a "Basic Price | Discount" pair under each date, e.g. 16 Sep … 1 Dec): every date is saved as its own revision and the **newest date is the current price**. If a refinery has no price in the newest date, its last price is still used, with a visible warning (*No new price in the 01 Dec revision. Using ₹… from 16 Sep*). A "–" in the Discount column means "no new discount": shown as "–", worked out with the last discount given. In the editor an empty discount box means "–", and 0 means no discount.
- A price list written as a circular (a line saying *EFF. 16.11.2026*, then a table with refinery, product, basic, discount) is understood directly. Other layouts go through the advanced column mapper under **Show advanced options**.

## Each user's own customers (version 3.3)

Sales users see only the customers they created, and the quotations, emails and rate history of those customers. The Admin sees everyone's, with an **Owner** column and filter, and can move a customer to another user (**Change owner**). Customers created before this version belong to whoever created them; ones with no known creator show as **Unassigned** (Admin only) until the Admin assigns them. Two users may each keep their own copy of the same company.

How it works: sign-in returns a signed ticket (`auth.js`); the page sends it in the `X-Session-Token` header; the server checks it on every request. Everyone signs in once more after deploying this version. Deploy **all** files, including the new `auth.js`.

## Refineries and duplicates (version 3.7)

A refinery is one company in one city. A sheet cell like "Mumbai, Maharashtra" makes **one** refinery (Mumbai); the state is only a note. RIL / Reliance Industries, HPC / HPCL and Vizag / Visakhapatnam count as the same.

Existing repeats that are clearly the same refinery (same company and city, a state-named entry when the company has only one city there, odd spellings of a company name) are **merged automatically** when an editor or admin opens the app, with a green "Cleaned automatically" banner and an **Undo** button (version 3.7.1). Unclear ones (for example HPCL (Maharashtra) when HPCL has both Mumbai and Pune) stay for **Master File -> Refineries -> Fix duplicate refineries**: check the suggested merges and press the button. All saved prices move to the refinery you keep. You can undo right after.

A refinery is always named after its **town**, never a state. A price that is left on a refinery that no longer exists (it used to show in small letters in the price editor, e.g. *bpcl-gujarat*) is moved to the right refinery automatically (version 3.7.2); if the app cannot tell, it shows the refinery name with an amber "not in refinery list" mark and **Fix duplicate refineries** lets you choose.

Every product shows a small vial in its real liquid colour (amber LDO, straw HSD, clear solvents, black furnace oil and bitumen). It moves gently and stays still if your device is set to reduce motion.

## Security model (audit update)

- **Signing in is required for data.** `GET /api/storage` and every `/api/crm/*` route answer `401` without a valid sign-in ticket, so a visitor who has not signed in receives no prices, customers or quotations. The page itself, `/health` and `/public/*` stay open: the page is the sign-in screen. A visitor may still send exactly two things — a sign-up request and a password-reset request — and those can only add a pending account or flag a reset, never change an existing one.
- **Passwords are stored as salted scrypt hashes.** Old plain-text records keep working: the first successful sign-in replaces the stored password with its hash (nothing is emailed, nobody is locked out, no password reset is forced). A password hash is never sent to any browser — not even the Admin's.
- **A password reset is a request only.** The person who asks cannot choose the new password (otherwise anybody could queue a reset on the Admin's account). The Admin types the new password when approving it.
- **There are no built-in accounts or recovery keys.** Every sign-in is checked by the server against the saved account list.
- **The Admin role is enforced by the server.** A sales user may write their own draft, their own quotations and the quotation counter; prices, refineries, transport rates, settings and branding are Admin-only writes, whatever the page shows.
- **`/health` reports honestly**: `200 ok` only while the database is usable, otherwise `503 degraded`.

### First run on an empty database

The very first account created on an empty installation becomes the Admin (there is nobody to approve it). Do this immediately after deploying, or set `SITE_PASSWORD` first so the window is behind the site password.

## Optional settings

Add these under **Environment Variables** in Render. None of them is required to start.

| Variable | What it does |
|---|---|
| `SITE_PASSWORD` | **Recommended.** Puts a password in front of the whole site (page, data and live sync), on top of per-person sign-in. Browsers show their normal user name / password box once. Share the password only with your team. |
| `SITE_USER` | Optional. If set, the box must also have this exact user name. If empty, any user name is accepted and only the password is checked. |
| `CORS_ORIGINS` | Only needed if the page is served from a different address than the API. Without it the API is same-origin only (no other website can call it from a browser). Your site address, e.g. `https://refinecalc.onrender.com`; separate several with commas. |
| `EXTRA_STORAGE_KEYS` | Only needed if a future version of the page saves a new kind of data. Comma-separated key names the server should accept. |
| `BODY_LIMIT` | Largest save the server accepts. Default `15mb` (it was 50 MB). |
| `SESSION_SECRET` | **Recommended.** Long random text that signs sign-in tickets. If not set, a key derived from `DATABASE_URL` / `SITE_PASSWORD` is used (changing the Neon password then signs everyone out once). |
| `RECOVERY_PIN` | Optional. The Master Recovery Key for *Forgot password*, checked on the server. There is no built-in key any more: without this (or a key saved in the app) *Forgot password* sends the request to the Admin to approve instead. |
| `DB_SSL_STRICT` | Certificates are **verified by default**. Set it to `false` only for a local database with a self-signed certificate — never for Neon or another hosted database. |
| `GOOGLE_MAPS_API_KEY` | A **browser** key from Google Cloud (enable *Maps JavaScript API*, restrict the key to your site's address). With it both route maps are drawn by Google Maps; without it they use the free Esri street map. The key is public by design — the page asks the server for it, it is never written into the page. |

### Tests

```bash
node --test test/auth.test.js                  # sign-in, permissions and password helpers
node --test --test-force-exit test/api.test.js # server boundary (needs TEST_DATABASE_URL, a throwaway database)
```

See `CHANGES.md` for everything that changed and what was left alone.

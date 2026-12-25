## 4.15.0 (v28) — CRM module: Leads → Quotation → Won/Lost → Purchase order → Delivery (built to the CRM SOP)

New sidebar group "CRM: Leads to Orders" (and Leads / CRM Tasks pills on the phone). Nothing else in the app was changed; the existing Customer Master, quotations and calculator work as before.
- **Leads (LD-YYYY-NNNNN):** add manually (new enquiry or existing customer with channel), import Excel/CSV with a saved column mapping, or Google Sheet live sync ("Publish to web" CSV link, every 15 min or "Sync now"). Duplicate check on mobile, email, GST and enquiry ID; a match to a customer is tagged Existing and linked; a match to an open lead is flagged for the CRM Admin to merge or keep; missing fields go to an import error list (downloadable). Rows already imported are skipped.
- **Lead page:** assign, log call/follow-up (next date, verbal yes), requirement clear, quotations with versions R0/R1… (revision note required, earlier versions read-only, discount %, discount approval note, validity 15 days, Expired flag), Mark sent (date + channel), "Make quotation in calculator" (the saved quotation is added to the lead), Customer PO received (= Won, only from a sent quotation, with PO copy), Mark Lost (reason list + remark ≥10 chars, competitor and price), Disqualify, Reopen (managers), Lost review, complaints, Save as customer, customer history, change history.
- **Purchase orders (PO-YYYY-NNNNN):** many per lead; dispatches (qty, invoice, vehicle, e-way bill, LR, transporter) with partial balance; delivery needs date + proof of delivery; delay with reason and new date; Not delivered with reason → Sales Manager approves. Lead becomes Completed when all its POs are closed.
- **Roles (SOP permission matrix, enforced on the server):** Lead Entry Executive, Sales Executive (own leads only), Sales Manager (team via "Reports to"), Senior Manager, Dispatch, CRM Admin. Set in CRM Settings & Roles. Defaults: Admin = all CRM rights, sales users = Sales Executive, view-only = no CRM.
- **Escalations:** the SOP triggers (not assigned, not contacted, quote not sent, no follow-up, quote expired, verbal yes without PO, Lost review/high value, complaint, PO not dispatched, partial balance, delivery not updated, closure approval, sync failing) with level 1 (Sales Manager) and level 2 (Senior Manager), Sunday off. Shown in Tasks & Escalations and emailed every 15 minutes when a level is reached; escalation log with time taken.
- **Metrics & reports:** the 14 SOP metrics with targets (changed only by the Senior Manager, recorded with date), escalations per executive (>3 flagged), and the 6 reports (pipeline, lead source, win/loss, lost reasons, PO delivery, non-delivery), all exportable to Excel.
- **Audit:** every change is written to a log that cannot be edited or deleted; leads and POs cannot be deleted.
- Server: new crmflow.js (own tables crm_leads, crm_pos, crm_flow_*), mounted from server.js; crm.js gains sendPlainNotice for reminder emails.

## 4.14.0 (v27) — payment method and matching terms & conditions

- **Payment method:** when credit days are 0 (Cash), the calculator shows Advance / Immediate (on invoice) / Against delivery. It is hidden with credit days. It never changes the price.
- **Terms & conditions follow the payment method:** the quotation's terms are the standard terms plus the payment clause for the chosen method (credit: "{days} days credit from the date of invoice"). The clause takes the place of the standard "Payment…" line. A quotation with products on different payment terms gets one "Payment for …" line per group. Used in the PDF, the "Email best options" quotation, the WhatsApp text (payment line) and the copied message. The short quotation email is unchanged (landed prices only; the terms are in the attached PDF).
- **Admin edits the clauses:** Master file → Quotation template → Payment terms (credit, advance, immediate, against delivery), with defaults and a reset button.
- **Change the terms for one quotation:** in the quotation panel, "Terms & conditions" shows the terms that will be printed; editing them changes only that quotation (with "Use the standard terms" to undo). Saved quotations keep the terms they were made with.

## 4.13.2 (v26) — Android app link

- Added assetlinks.json (next to server.js) from the PWABuilder package (package com.onrender.price_calculator_1.twa). The server serves it at /.well-known/assetlinks.json as application/json, without a redirect or the site password, so the Android app opens full screen without the browser bar. The file holds only the public certificate fingerprint; the signing key is not in the project.

## 4.13.1 (v25) — install help that always works, ready for an APK

- **"📲 Install" button always shows on Android and iPhone** (unless already running as the installed app). When Chrome offers installation it installs in one tap; when it has not (yet), the button opens step-by-step help instead of doing nothing: open in Chrome (not inside WhatsApp/Gmail), delete the old shortcut, menu ⋮ → Install app (or Add to Home screen → Install), with a "Copy link" button. iPhone: Safari → Share → Add to Home Screen.
- Checked with Chrome's own installability test: the app has no installability errors (manifest, 192/512/maskable icons, service worker, start URL, standalone display).
- **APK ready:** new route /.well-known/assetlinks.json (served from an assetlinks.json file next to server.js, or the ASSETLINKS_JSON environment variable). With it, an APK made with PWABuilder opens full screen without the browser bar.

## 4.13.0 (v24) — install as an app, phone fixes, transport on/off in quotations

- **Install as an app:** added a service worker (it caches nothing, prices stay live; offline it shows a short "you are offline" page) and an "📲 Install app" button in the top bar. Android/Chrome: one tap installs it, and it opens in its own window from the home screen. iPhone: the button explains Safari → Share → Add to Home Screen. Remove an old home-screen shortcut first.
- **Product search on phones:** a tapped suggestion is now taken on the end of the tap. Before, the form redrew under the finger: the rest of the tap could land on the "＋ New" customer button (the full-screen new-customer pop-up) or the typed text picked the first match instead of the product tapped, so it had to be done twice. Same fix in the depot product search.
- **No automatic new-customer pop-up:** it opens only from "＋ New".
- **Depot selected:** no suggested outside transporter; the price card says "Our own transport from <depot town>".
- **Show transport on the quotation (tick box in the quotation panel, on by default):** unticked, the quotation shows only the rate per unit with and without GST, on screen, in the copied message, in the WhatsApp text and in the PDF (no basic/transport columns). The price does not change. Each saved quotation remembers the choice.
- **Quotation email:** gives only the landed price per unit without GST and with GST for each product. No breakup, order total or validity (they stay in the attached PDF).
- **Phones:** the quotation bar at the bottom is one slim row (rate, Keep, Quotation, Copy) and the page leaves room below it, so it no longer hides content.

## 4.12.0 (v23) — depots get their own simple page

- **Depots are no longer shown as refineries.** They are left out of the Companies list and get their own "🏬 Our depots" section, each with an "Open depot · products & prices" button. The depot page says "Depot", has "← Back to Depots", Activate/Deactivate and Delete depot.
- **Add a depot in two steps:** name + town (+ state), then the depot page opens to add products. The old long form with product rows is gone.
- **One form to add or edit a depot product:** 1) Which product? (search box with suggestions; a name that is not in the list offers "＋ Create new product", with MT/KL) 2) Where does the depot get it? (refineries that have a price for it are listed first with their price, others below, or "Our own stock") 3) Transport to the depot, or the depot price for own stock; optional depot discount. A live line shows refinery price − discount + transport = depot price.
- **Depot product list:** a table with product, bought from, refinery price − discount, transport, depot price (live from the refinery's latest list), depot discount, and Edit / Remove. A removed product is no longer quoted from that depot, even from older price lists.
- **Delivery rates from the depot** can be added and removed on the depot page (towns without a rate use the road-distance estimate).
- **Refinery "Add product":** when the search finds nothing, it now says whether the product is already at that refinery or not in the catalogue, with "＋ Create … and add it here".
- Fixed: the phone "Effective from" line (v21) also showed on wide screens.

## 4.11.2 (v22) — nearest depot on top, app name in account emails

- **Depot first:** when our own depot stocks the product (it is in the depot's product list and not switched off) and is the closest supply point to the delivery town by road, it is shown first and used as the suitable option with its calculated price (depot price + transport from the depot town), even if a farther refinery is cheaper. The card says how much above the lowest it is, and cheaper refineries say "cheaper, but farther than the depot". Example: MTO at the Nagpur depot, delivery to Saoner → Nagpur depot on top. Without depot stock the cheapest landed price ranks first as before.
- Added Saoner, Katol and Umred to the built-in town map, so their distance works without an internet lookup.
- **Account emails:** password, reset-code, sign-up and approval emails now read "GEPL Price Intelligence" in the subject and the green heading. The sender name is no longer changed: it stays the one set up in Settings → Email & Images (v21 had overridden it).
- Other old "Quote Desk" wording renamed: sign-in button ("Sign In to GEPL Price Intelligence"), the access-request line, the sender-name placeholder, the copied login text, and the side-menu group ("Home & Quotations").

## 4.11.1 (v21) — fixes from the handwritten list

- **Effective from on phones:** the "Effective from … · Next revision …" line now shows under the top bar on phones and tablets (the top chip only fitted wide screens).
- **Depots:** a depot stocked from a refinery now takes that refinery's latest price (after discount) plus the inbound cost, so a new refinery list moves the depot price too (a price typed for the depot in the same or a newer list still wins). Its freight is worked out from the depot town to the customer (a saved depot delivery rate first, else road distance × ₹/km); a depot town the map list does not know is looked up so the distance is real. Result cards show "🏬 Depot" and "📍 Nearest · ~km" on the closest supply point, and the transport line shows the road estimate with its km.
- **Home-screen logo:** added a web app manifest, app icons (Goverdhan mark), apple-touch-icon and theme colour, so "Add to Home screen" shows the logo. The icon files are reachable without the site password.
- **Product search on phones:** replaced the browser datalist (phones often show no suggestions for it) with our own list. Matching is word by word on name, short name, code and aliases, so "furnace oil", "furnace" and "fo" all find Furnace Oil (FO).
- **Account emails:** password, reset-code, sign-up and approval emails now say "Goverdhan Price Intelligence" in the subject, heading and sender name (they said "Goverdhan Quote Desk"). Quotation emails are unchanged. The copied login text also says Goverdhan Price Intelligence.

## 4.11.0 (v20) — sign up with Gmail, Admin approves, reset password by email

- **Sign up:** a new person enters name, Gmail and a password (min 6). The app emails a 6-digit code to that Gmail; once it is typed in, the account is created as "pending" and cannot sign in. Signing in with the right password while pending says "waiting for the Admin to approve".
- **Approval:** the Admin approves in Users → Requests as before (and chooses the role). The person gets a "your account is approved" email and signs in with the password they chose.
- **Forgot password:** the person enters their Gmail; the app emails a 6-digit code (valid 15 minutes, works once, 5 tries); they type it with a new password and are signed in. All their other sign-ins end. "Ask the Admin to reset it" and the Master Recovery Key are still there under "No email? Other ways".
- **Security:** the answers never reveal whether a Gmail has an account; codes are kept only as a keyed hash in server memory; at most one code email a minute and five an hour per address; 15 tries per 15 minutes per IP.
- All emails go out through the sender set up in ⚙️ Settings → Email & Images.
- New endpoints: POST /api/auth/signup/start, /api/auth/signup/verify, /api/auth/forgot/start, /api/auth/forgot/finish.
- test/api.test.js: the sales account is created with "Add a person", as the server requires since 4.4; all 34 server tests pass.

## 4.10.1 (v19) — NAYARA Vadinar and Jamnagar are one refinery

- NAYARA (Vadinar) and NAYARA (Jamnagar) are merged into one refinery, "NAYARA (Vadinar/Jamnagar)", automatically when the app opens (saved to Neon by the first admin or editor who opens it). All saved prices of both, in every price list, move to the one entry, so the calculator, refinery rates, price history and the Excel/PDF downloads show it once. Where both had a price in the same list (they were identical), one is kept.
- A later price sheet that names either "NAYARA (Vadinar)" or "NAYARA (Jamnagar)" fills in this one refinery instead of creating a second one. Transport rates from both Vadinar and Jamnagar apply to it.
- Quotations already sent keep the refinery name they were sent with.

## 4.10.0 (v18) — easy-to-read Price History

- Price History & Trends now opens with a plain summary: four tiles (newest price list, how many prices went down, how many went up, average change), a card for every product (lowest refinery rate and where, a small trend line, ▼ green cheaper / ▲ red dearer versus the previous list), and a "Biggest changes" list.
- Click a product card to see every refinery for it (chart and table, as before). "Compare any two price lists" is folded away below.
- The refinery lines in the chart now use eight clearly different colours (before, three of them were shades of green).

## 4.9.1 (v17) — see where the data is in Neon

- Cloud Sync (admin only) has a new box "Where the data is in Neon": the Neon endpoint and database name this server writes to, every table with its row count, and the entries inside app_kv_store (price lists, refineries, products, routes, settings). New admin-only endpoint GET /api/admin/db-info.
- Checked the LDO price history: all 6 refineries in both cycles are listed and every change (16 Dec minus 01 Dec) is correct. Lines that look missing in the chart sit on top of each other because those refineries have the same prices.

## 4.9.0 (v16) — quotation follows the calculator

- The quotation now follows the calculator by itself: change the product, quantity, delivery town, credit days, refinery, margin or discount and the quotation line changes with it (marked "follows calculator"). The customer name follows the calculator's customer; a customer picked from the Customer Master also brings email, phone, address and GSTIN.
- To quote more than one product in one PDF, press "📌 Keep & add another product": that line is kept, and the next product you calculate is added as a second line.
- A product with no price removes the following line (kept lines stay).
- Unchanged: after saving or sending, the quotation clears and stays empty until the calculation changes; the duplicate-send warning and the busy lock stay.
- The "Email the best options · Choose customer & email…" bar moved from above the refinery list into the quotation panel.

## 4.8.3 (v15) — date shown once, on top

- The "Effective from … · Next revision …" chip is back in the top bar, as before.
- The calculator's own revision box ("Refinery Revision" / "Prices effective from") is removed, so the date is shown only once, on top. The calculator always uses the current revision (an older choice saved earlier is cleared).

## 4.8.2 (v14) — price history Excel layout

- The price history download is now one sheet: one row per product + refinery (Product, Refinery, Unit), then for every cycle, newest first, three columns under its date: Refinery rate, Discount, Our rate. Blank = no price in that list. Header rows and the first three columns stay in place when scrolling.

## 4.8.1 (v13) — rate editor shows the price that is carried forward

- In the rate editor, a line with no price in this revision showed "0" as if the price were ₹0, and its change showed a fall (for example −₹87,000). A 0 is now treated as blank: the box is empty ("blank = last price") and "Our price" shows the earlier price in amber with "previous cycle · date", which is the price the calculator keeps using.
- "Last price" (was "Previous basic") now looks back through every earlier revision, not only the one just before, and shows its date. A line that never had a price says "no earlier price".
- Why a refinery such as NAYARA (Vadinar) appears in the editor but not in the price view: the editor lists every product a refinery is set up to sell, so it can be filled in. The price view and calculator only list refineries that have (or had) a real price.

## 4.8.0 (v12) — cleaner top bar, previous-cycle prices, price history download

- The "Effective from" chip in the top bar and the calculator's "Refinery Revision" box showed the same thing. They are now one control in the calculator: "Prices effective from [date (current)]" with the next revision date beside it.
- Removed the "Gmail Sign In" button and the Google "G" icon from the top bar. The signed-in name and role stay.
- A product with no price in the current cycle shows the price from the previous cycle, labelled: "Previous cycle price: there is no price for this product in the current … cycle, so ₹… from the … cycle is shown".
- When no refinery has a price under the product itself, a rate saved under another spelling of the same product (for example "HEXANE FOOD GRADE" for Hexane) is used. A different grade is never borrowed (VG-10 does not take VG-30's price).
- "Why no price?" (admin only) now opens by itself, lists every saved revision, and lists the products that do have a price.
- New "⬇ Price history" Excel download (Refinery Rates page and Price History page): every saved price list, one row per price per cycle, plus a sheet with a column per cycle. Every cycle is already kept in the database, so the history grows by itself.

## 4.7.2 (v11) — older rates found again

- When two price lists were saved in the same fortnight, a dash in the later one replaced the real price from the earlier one, so that price was lost. Now a dash keeps the earlier price.
- A rate saved under a product or refinery id that was later merged, renamed or re-created (the old id kept as an alias) is found again and used, with the usual "old price" note.
- Admins see "🔍 Why no price?" on the "Enter Basic Price" screen: every saved rate that looks like the product, by revision, and why it was not used.

## 4.7.1 (v10) — quotation rollback

- Rolled back the v9 automatic filling of the quotation from each new calculation. The quotation drawer works exactly as in v8 again: calculate a price, then press "+ Add to quotation".
- Kept from v9: the quotation clears after it is saved or sent (and stays cleared after a reload), a warning before sending the same quotation again within 15 minutes (press again within 20 s to confirm), and the send buttons are disabled while a save is running.
- Nothing outside the quotation part changed.
- Note: the "Enter Basic Price for <product> to Calculate" list is not new. It appears when a product (e.g. Hexane) has no 15-day rate saved in any cycle, so there is no price to quote. Enter the rate in 15-Day Refinery Rates (or in that list) and the quotation section appears.

## 4.7.0 — Quotation fills itself and clears after sending
- **A new calculation goes into the quotation automatically:** into an empty quotation, or replacing the line for the same product and delivery town (quantity, margin, credit or source changed). Other products are still added with "+ Add to quotation", so a multi-product quotation keeps working.
- **The quotation clears after it is saved, emailed, sent by WhatsApp or drafted in Gmail.** It already cleared on screen, but the cleared state was not saved, so the old lines came back after a reload or sync and could be sent again. Now it is saved at once, and the same calculation does not refill it; only a changed calculation does.
- **No double sends:** buttons are disabled while a quotation is being saved; a second press during a save is refused; pressing with an empty quotation explains it was already sent; the same lines for the same customer within 15 minutes ask for a second press (within 20 s) before a new number is made. In the "Quotation saved" box, Gmail draft and WhatsApp work once and ask before sending again.

## 4.6.0 — Email the quotation from the app (signature with logo)
- **Why the sales user's email had no logo:** "Send via Gmail" opens a Gmail draft through a link, and a Gmail link can only carry plain text, so the signature arrived as text and no picture can be included. The app's own emails (test, invites, CRM quotations) are HTML and showed the logo.
- **New in the quotation drawer: Customer email + 📧 Email quotation.** Saves the quotation and sends it from the app through Settings → Email & images: the same message as the Gmail draft, the sender's signature with the company logo, and the PDF attached. The sender's name is shown as "<name> - <company>" and Reply-To is the sender's own email, so the customer's answer reaches them. Click once to see the address, again to send. Limited to 60 emails per person per hour; view-only accounts are refused.
- The old button is now **✉️ Gmail draft** (plain text, for anyone who wants to write in Gmail).
- The WhatsApp number box now has the same style as the other boxes.

## 4.5.1 — Signature fixes
- **PDF and email: company name no longer printed twice** above "Authorised Signatory". The PDF prints "For <company>" once, then the signer's own name from their signature (or the template's signatory name only when it is a person, not "For <company>" again), then the designation. The email's closing block skips the same repeat.
- **Signature editor:** "Show the company logo" works without saving a logo in Logo & brand first (the built-in Goverdhan logo is used, shipped as `brand-logo-default.png`); new **🏢 Fill in company details** button copies company, phone, website and address from the Quotation Template. Logo shown at 140 px so the wide logo is readable.
- **Drafts use the signature:** Send via Gmail and WhatsApp drafts end with the person's signature (loaded before the draft is built); Google Script / Brevo emails already did. The help text explains turning off Gmail's own signature to avoid two.

## 4.5.0 — Email signatures
- **Settings → My email signature** (everyone): closing line, name, designation, company, phones, email, website, address and an optional company logo (from Logo & brand), with a live preview rendered by the server exactly as the email shows it. Choose "Use my own signature" or "Use the company signature".
- **Company default (Admin):** used for everyone without their own; each person's own name and Gmail are filled in automatically.
- Added to every email the app sends: quotation emails (replaces the old "Warm regards" block), invites, temporary-password mails and the test email. WhatsApp drafts end with the text version.
- **Never twice:** emails sent by the app (Google Script, Brevo, SMTP) do not get Gmail's own signature; if the typed message already holds the signature (name plus phone or email), the app adds none. "Send via Gmail" opens Gmail's compose window, which adds the Gmail signature, so the app adds nothing there.
- **Safe and private:** every field is cleaned to one line and HTML-escaped (website must be a plain web address). Signatures are stored under the server key `signatures`, never sent through `/api/storage`; `/api/me/signature` returns only the caller's own, and only the Admin can change the company default.
- The logo is served at `/brand-logo` (public, no password, so email programs can show it). Set `PUBLIC_URL` on Render if the app is reached through more than one address.

## 4.4.0 — Security review: passwords and client details stay with their owner
- **Built-in admin removed:** the page no longer adds a "dmegepl / admin123" Admin to the account list. An Admin's browser used to send that record back to the server on every save, which could create the account or, when the stored record had no timestamp, reset its password to admin123. **Change the real Admin password after deploying.**
- **Passwords only change through the sign-in endpoints.** A storage save (`/api/storage`) can no longer replace a stored password or reset request, and a brand-new account arriving in a storage save gets no password (use Add a person). Approving a password reset now calls `/api/auth/users/password`.
- **Password changes sign out old sessions:** changing your password, an Admin reset or a recovery-key reset ends every sign-in ticket issued before it (`sessionsValidAfter`); the device that made the change gets a fresh ticket.
- **View-only accounts are enforced on the server:** a Viewer with quoting switched off can no longer save quotes, quote logs, the quote counter, or create/edit/email customers and quotations (403), even by calling the API directly.
- **Switched-off accounts cannot be reopened by a visitor** sending a new sign-up for the same Gmail with their own password (that would have inherited the person's customers). A waiting sign-up keeps the password it was first sent with.
- **Shared PCs:** signing out removes this browser's copy of quotations, quote logs, the calculator draft, the account list and sign-in settings. A non-admin's browser keeps only their own account.
- `/api/crm/config` no longer shows the company sending address to visitors who are not signed in.
- Re-checked and unchanged (already correct): customers, quotations, email logs, rate history, stats and activity are filtered by owner on the server; other users get 404; `/api/storage` sends non-admins only their own account (no hashes), own quotes and own logs, and no sign-in or mail settings.
- Tests: 19 unit tests (`test/auth.test.js`) plus a 60-check API run with Admin, Edit, Quote-only and Viewer accounts on PostgreSQL.

## 4.3.1 — Email works on Render's free plan
- **Why emails failed with "ETIMEDOUT":** Render's free web services block outgoing SMTP (ports 25, 465 and 587), and a Gmail App Password sends over SMTP (smtp.gmail.com:465). The connection never opens, so nothing can be sent, whatever the password. See https://render.com/changelog/free-web-services-will-no-longer-allow-outbound-traffic-to-smtp-ports
- **Settings → Email & images now asks "How should emails be sent?"** with three choices:
  - **Gmail via Google Script (recommended):** a short Google Apps Script in the Admin's own Google account sends the mail with MailApp over HTTPS, so emails still leave from that Gmail. The page makes a random key, puts it in the script and gives a Copy script button plus 4 setup steps. Free (about 100 emails a day on a personal Gmail).
  - **Brevo:** API key + a sender address verified in Brevo, over HTTPS. Free 300 emails a day.
  - **Gmail App Password:** as before, now marked as needing a paid Render instance.
- New settings are stored like the others: Script key and Brevo API key encrypted with AES-256-GCM (`SESSION_SECRET`), never sent back to the browser; an empty box keeps the saved value. Optional sender name.
- When Gmail SMTP cannot even connect (connection or greeting timeout, refused, unreachable), the error now says **nothing was sent**, explains the Render block and points to the two HTTPS methods, instead of "the connection broke … not known whether delivered".

## 4.3.0 — Settings page, simpler Users & access, Email & images restored, temporary passwords
- **Settings is a page:** clicking Settings in the menu opens it directly (no drop-down). Admin cards: Users & access (shows how many requests are waiting), Email & images, Neon / Render sync, Activity logs, Logo & brand, Multi-PC sync. Everybody: Appearance (White / Dark) and My account & password.
- **Users & access** has three tabs: **Team**, **Requests** (sign-ups and password resets, with a count; the page opens here while something is waiting) and **Add a person**. Each person is one tidy row; their role, switches and buttons open with **⚙️ Manage**.
- **Email & images restored (Admin only).** The per-person "⚙️ Email & Images" screen and its server routes were removed by the 15 Dec commit "version_03.9" (it replaced server.js, auth.js and index.html with an older copy). It is back as one company setup under Settings → Email & images: sending Gmail + Google App Password, Cloudinary cloud name, API key and secret, a **Send me a test email** button and **Remove saved setup**. Stored on the server only (database key `mailConfig`, App Password and Cloudinary secret encrypted with AES-256-GCM using `SESSION_SECRET`); never part of `/api/storage`; non-admins get 403; once saved, secrets are never shown again and the API key shows only its last 4 characters. Used for invite and temporary-password emails, emailed quotations and quotation images; without it the Render `GMAIL_*` / `CLOUDINARY_*` variables are used as before.
- **Temporary passwords:** *Add a person* has an optional **Temporary password** box (type one, press 🎲, or leave empty for an automatic one); it is emailed with the sign-in link. A password-reset request has **✉️ Email a temporary password**. When the email cannot be sent, the Admin sees the temporary password once (with Copy buttons) to hand over another way; it is never stored in plain text.
- The menu handle now follows the real edge of the menu, so it no longer covers the Settings item on wide or zoomed screens.

## 4.2.1 — Master File out of Settings, account and sync screens are Admin only
- **Master File & Uploads** (Refinery Rates … Quotation Template, Master .xlsx, Upload file) is now its own menu group with an open / close arrow, no longer inside Settings.
- **Settings** now holds User & Admin Options, Neon / Render Sync, Activity Logs, Multi-PC Sync, Appearance and Logo & Brand. Everyone except the Admin sees Appearance only, and opening those pages by their address sends a non-admin back to the calculator.
- **Server (`auth.js`):** a signed-in user who is not the Admin now receives only their own account from `/api/storage`, without password-reset flags or notes, and no sign-in settings (the saved recovery key, removed accounts). Before, every signed-in user's browser received the full account list and the sign-in settings, including any recovery key saved in the app. The Admin still receives everything except password hashes. Account, password and invite endpoints already refused non-admins (403); that was re-checked.
- New test in `test/auth.test.js` (16 pass).

## 4.2.0 — Menu handle, collapsible menu groups, WhatsApp, cycle dates, rate downloads
- **Menu handle:** the hide / show arrow moved out of the header to a round handle on the edge of the left menu, half way down. It turns green with a "Hide menu" / "Show menu" label on hover, stays at the screen edge when the menu is hidden, and Ctrl+B (Cmd+B) also hides / shows the menu.
- **Home & Quote Desk** and **Customers & Quotations** open and close with their own arrow, like Settings; each remembers its state on this device.
- **One email bar instead of two lists:** the separate "Email the best 3 options" table repeated the first three refineries of the list below it. It is now one slim bar (Email the best 3 options, ranks 1–3 below) with the same Choose customer & email button.
- **Quotation drawer:** new *Customer number (WhatsApp)* box (filled automatically when a saved customer has a mobile) and a **Send via WhatsApp** button. It saves the quotation, downloads the PDF and drafts the message for that number. On a computer the draft opens inside the WhatsApp Desktop app that is already open (no new browser tab); without the Desktop app, WhatsApp Web opens in one tab that later quotations reuse. On a phone the WhatsApp app opens. The user checks the message, attaches the downloaded PDF and presses Send. The "Quotation saved" window has the same button. Nothing else in the drawer changed.
- **Effective date follows the cycle (1st–15th, 16th–end of month):** the header, calculator and Master File show "Effective from 16 Dec 2026" on 19 Dec, with the date of the price list the rates come from when no newer list is saved. Quotation validity now runs to the end of the current cycle (it used to end with the cycle of the last uploaded list, which could already be over). *Type the prices manually* starts on today's cycle date, or opens that revision if it already exists.
- **Refinery rates download is back:** Master File → Refinery rates → Current prices has **⬇ Excel** and **⬇ PDF**. Every line shows its *Rate date*; a line with no price in the current cycle is marked **OLD RATE – from <date>** (Status column in Excel, shaded with "*old" in the PDF), and the top of the file says how many lines are old.

## 4.1.1 — Collapsible left panel, cleaner price-list Excel
- Arrow button in the header hides / shows the left panel (remembered on this device).
- Master .xlsx download: the Refinery rates sheet lists only the lines that have a price in the current revision (no lines carried from older dates, no blank-price lines); a missing discount shows "-".
- The old-dates "Rate history" sheet is no longer in the download (history stays available in the app under Rate History / Analysis).

## 4.1.0 — Shorter calculator form, Settings group
- Removed the Quick Select Product chips and the Frequent Delivery Towns chips (the towns list was built from past saved quotes, not real deliveries).
- Product is now a search box: type part of a name or code (MTO, ldo, hex, furnace) and press Enter or pick from the list.
- Sidebar: Master File & Uploads, Access & Cloud DB, Multi-PC Sync, Appearance and Customize Logo & Brand are grouped under one collapsible **Settings** item. It opens automatically on those pages.

## 4.0.5 — Gmail draft reuses one tab
- Send via Gmail opens the draft in one named Gmail tab; later quotations reuse that tab instead of opening a new one each time.

## 4.0.4 — Quotation line shows the quantity totals
- Each quotation line now shows two columns: per unit and for the full quantity (Basic price, Transport, Without GST, GST, With GST), e.g. 30 KL: 24,00,000 + 1,35,000 = 25,35,000 + GST.

## 4.0.3 — Clean quotation lines, reliable PDF download
- Quotation drawer lines now show only: Basic price, Transport, Without GST, With GST (per unit). Internal details (refinery, credit, order text) removed from the drawer.
- After Save & Download PDF a "Quotation saved" window appears with Download PDF, Open PDF and Send via Gmail buttons, so the PDF can always be downloaded with one tap even if the browser blocks the automatic download.
- Server: quotation numbers saved by Sales users now persist (the counter was ignored for non-admin users, which could repeat numbers).

## 4.0.2 — Messages were hidden behind the quotation drawer
- Pop-up messages ("Enter the customer name first", "Couldn't save: …", "Saved as … & downloading PDF") appeared behind the quotation drawer, so pressing Save & Download PDF looked like it did nothing. Messages now show on top, at the top centre, and stay longer when they are long.

## 4.0.1 — Send quotation via Gmail, customer name fix
- New **Send via Gmail** button in the quotation drawer: saves the quotation, downloads the PDF and opens a Gmail compose window with subject and message filled in. The recipient is left empty so the user types the client's email and attaches the downloaded PDF.
- Fixed: the customer name was missing in the quotation PDF when it was typed in the calculator's customer box (it showed in the drawer but was not stored in the quotation). The name is now read from the drawer field when saving, drafting or sending, and carries over from the calculator.
- Drawer title is white on the green header.

## 4.0.0 — Clean light UI + new name
- App renamed to **GEPL Price Intelligence** (browser title, header tagline, page heading, master-file/PDF labels, login prompt).
- New Clean light look: light header with the Goverdhan logo, Goverdhan green + gold palette, green result card, uniform input cards, light dock and green quotation drawer.
- Internal ids (`/health` service name, saved-setting keys) are unchanged on purpose so existing sessions and saved settings keep working.

# Version 3.9.8: one name per person, change-your-own-password, and a phone-fit pass

- **Name shown once.** The account cards and the *Edit details* form no longer show a second "Username". The Gmail is the sign-in name; an older separate username keeps working and is left alone, unless it was only a copy of the old Gmail (then it follows the corrected Gmail).
- **Change my password.** Anybody signed in can open *Account / Gmail Sign In* → **🔑 Change my password**, type the current password, the new one twice, and save. The current password is checked first (8 wrong tries lock it for 15 minutes), the new one is stored only as a salted hash, and nobody is signed out. New endpoint `POST /api/auth/password/change` in `server.js`. The Admin's *Set password* for others is unchanged.
- **Phone fit.** Checked all 16 screens at 360 px and 390 px wide: no screen is wider than the phone any more. The company logo no longer overlaps the sign-in badge (the long company name is hidden on phones to make room), buttons and boxes are larger to tap, input boxes use 16 px text so iPhones do not zoom in when you tap one, wide tables scroll inside their own box, and dialogs scroll when taller than the screen.

---

# Version 3.9.7: User & Admin tab redesigned, and a wrong Gmail or name can now be corrected

- **Fixed:** correcting a person's Gmail (or name or username) did nothing. The server recognised an account by its Gmail, so a corrected address looked like a new person and the old wrong one was kept (or came back as a duplicate). Accounts are now matched by their id, so the correction replaces the old details. The password, access level and quotations stay with the account, and the person signs in with the new Gmail and the same password.
- **✏️ Edit details** on every account opens a small form for name, Gmail and username. It checks the address, refuses one already used by another account, and saves only when you press *Save changes* (before, every typed letter was saved as you typed).
- **New look for the tab:** summary tiles (accounts, admins, can edit master, blocked, pending) that also act as filters, a search box, and one card per person with an avatar, role badge, "You" marker, and switches for *Edit master*, *Quoting* and *Can log in*. Password, invite link, switch-to-user and remove work as before.
- Nothing else in the app was changed. `server.js` is needed on Render for the Gmail fix.

---

# Version 3.9.6: start-fresh buttons for tanker capacities

- **🧹 Clear all tanker capacities** (Master File → Transporters, Admin only, asks twice): blanks every tanker capacity and any plain "NN KL/MT ..." type name, so the real numbers can be typed in again. Names that are not a plain size (such as "Insulated"), phone numbers, products, origins and rates are not touched. A capacity typed afterwards is saved at once and its plain name follows it ("24" becomes "24 KL Tanker").
- Clearing refinery rates uses the existing **Delete All** button on Master File → Refinery rates (Admin only, asks twice). It empties every price revision and leaves refineries, products, transporters and transport rates as they are; checked that it stays empty after a reload.

---

# Version 3.9.5: tanker labels follow the real capacity, and only the Admin can touch accounts

**Tanker capacity.** A transporter card showed the tanker's *name* (for example "20 KL Tanker"), which could disagree with its saved capacity, and every new tanker was given 20 KL without being asked. Now the card shows the real capacity when the name is a plain "NN KL/MT Tanker" that disagrees with it (a custom name such as "Insulated" is kept), editing the capacity updates such a plain name, and a new transporter or tanker starts with no capacity instead of 20. Saved capacities are never changed by the app.

**Who can change what.** The server now gives a user whom the Admin allowed to *edit master files* the right to save prices, refineries, transport rates, settings and the quotation template. (Before, such an editor's changes looked saved on screen but the server ignored them.) Accounts, roles, passwords, sign-in settings and branding remain Admin-only on the server (`403` / ignored), and the page itself no longer opens the accounts screen for anybody who is not an Admin.

**Checked** against a running server with an editor account: master data saves; adding an account, making herself Admin, changing another person's password, `authSettings` and `brand_settings` are all refused; `node --test test/auth.test.js` passes (15).

**Deploy note:** this needs `server.js` and `auth.js` as well as `index.html` on Render. If the live site still lets an editor change passwords, the live server is older than the repo.

---

# Version 3.9.4: a price revision dated in the future is not "current" until its date arrives

**What you saw.** The header (and the phone) showed *Current prices effective 01 Jan 2027* while today is in December, because a revision dated 01 Jan 2027 had been saved.

**Why.** "Current" meant the newest-dated revision, whatever its date.

**What is changed**
1. A revision becomes current on its effective date. Until then the previous revision stays the current one everywhere: the header and phone chip, *Next revision*, the Master File page, the calculator's price lookup, the quotation "Refinery Revision" list and quotation validity.
2. If every saved revision is still in the future, they are all shown rather than nothing.
3. **Revisions always start on the 1st or the 16th.** An upload made on the 10th (or a file dated the 10th) is saved as the 01st revision; one made on the 20th as the 16th. A date typed by hand snaps the same way, and a manual new revision starts on the current period's 1st/16th instead of the next one.
4. **Revisions saved earlier are moved to their cycle start too.** A revision dated 07 Dec shows as 01 Dec (the calculator's *Refinery Revision* list, the header, the Master File page); two saved in the same half of a month become one, the later price winning and a line only the earlier one priced kept. It happens once when an Admin/editor opens the app and is saved; prices are unchanged.
5. The Master File page lists such a revision as *starts 01 Jan 2027 · not in use yet* with a blue notice, so a wrongly dated upload can be found and its date edited under *Revision history*. Nothing is deleted or changed in the saved data; on its start date the revision takes over by itself.

**Checked** on the running app with a real server: with revisions 01 Dec 2026 and 01 Jan 2027 saved, the header shows 01 Dec / next 16 Dec, prices are the December ones, and on 02 Jan 2027 the 01 Jan revision becomes current.

---

# Version 3.9.3: the Admin can set any password, their own included

**What you saw.** Once an account's emailed password was lost there was no way to give that person a new one — the only route was *Forgot Password* and the recovery key, and an Admin who forgot their own password had no option in the panel at all.

**What is changed**
1. **Every row in *Approved Team Accounts* has a 🔑 Set Password button.** It opens a small editor in that row: type the new password (at least 4 characters) and press *Save*.
2. **✉️ Email New** generates a random password, stores only its hash and emails it to that person's Gmail — the same way an invite does.
3. **The Admin's own row works too**, so a forgotten Admin password can be replaced from the panel without signing out. Sessions are untouched by a password change.
4. **Only an Admin can do it.** A signed-out visitor or a normal user gets 403, and a password shorter than 4 characters is refused.

**Checked:** in the running app, signed in as the Admin — a new password was typed for a test account through the row editor and the toast confirmed it; signing in with it returned HTTP 200 while the previous password returned 401; *Email New* reported the mail failure plainly (no mail provider in this environment) and the typed password stopped working. Non-admin and signed-out calls get 403, a 3-character password gets 400, and the database holds only `scrypt$…` hashes. `npm test` 15/15 and `npm run test:api` 15/15 (2 new tests for this endpoint) pass. The test accounts were removed afterwards.

---

# Version 3.9.2: a team member's password is created once and emailed, never asked for again

**What you saw.** Every time something changed on GitHub the accounts page asked for a password again — the *Set Password* box in *Invite & Pre-Approve User* (with the browser's password manager offering a strong one) and the empty *Password* box in every row of *Approved Team Accounts*.

**What is changed**
1. **The password is generated on the server, once.** Inviting a Gmail address creates the account, stores only its salted hash in the Neon database and emails the password to that person. There is no password box to fill in anywhere.
2. **It is never regenerated.** Re-inviting an existing account, saving the account table, editing a role or a deploy keeps the saved password exactly as it was, so nobody has to set a new one — it stays valid until the person changes it themselves (Forgot Password → Admin approves).
3. **Delivery is reported.** The invite answers *password emailed to them*, or says plainly that the email failed and why, so a missing email setup cannot be mistaken for a working invite.

**Checked:** in the running app, signed in as the admin — the invite panel has no password field, the accounts table has no Password column, and inviting `qa-test@example.com` showed *password emailed to them* with the new row. Behind the screen: the generated password reached the mail provider, only `scrypt$…` hashes were in the database (no plaintext anywhere), signing in with the emailed password worked, and after a server restart, a full account-list save without passwords and a second invite for the same address, the same password still worked and no second email was sent. A signed-out visitor and a non-admin both get 403. `npm test` 15/15 and `npm test:api` 13/13 pass. The test accounts were removed afterwards.

---

# Version 3.9.1: price history shows the moves, not just the newest fortnight

**What you saw.** In *Price History & Trends* a refinery that is missing from some revisions showed no change at all — BPCL (Hazira) read ₹72,770 → ₹88,762 with the jump blank, and *Last change* said **no change** whenever the two newest revisions happened to match, even though the price had moved a fortnight earlier.

**What is changed**
1. **Every price is compared with that refinery's last real price.** A jump across revisions that skipped it now shows, marked with the revision it came from (*+15,992 since 16 Sep*).
2. **Last change is the last revision that actually moved the price**, with the two dates under it (*▼ −15,992 · 01 Nov 2026 → 01 Dec 2026*). A refinery whose price never moved still reads **no change**, and one with a single price reads **—**.

**Checked:** the attached `GEPL_Prices_Upload1.xlsx` was read with the app's own upload parser (6 revisions: 16 Sep, 01 Oct, 16 Oct, 01 Nov, 16 Nov, 01 Dec) and the trends table was rendered from it. BPCL (Hazira) now shows *₹88,762 +15,992 since 16 Sep* with *▲ +15,992 · 16 Sept 2026 → 01 Nov 2026*; HPCL (Mumbai) keeps its step-by-step changes (*+7,620 … −16,330*); a single-price refinery shows **—**; a flat line shows **no change**; no console errors. The signed-in screen itself was not re-captured because the preview browser has no session and the app's login gate needs real credentials.

---

# Version 3.9.0: a depot knows what it bought, what it makes, and what delivery costs

**What you saw.** *Add Depot* could only pick a product and type one basic price, so a depot could not say that a product came from BPCL, could not add a product we manufacture ourselves, and did not carry the transport that brought the stock in.

**What is changed**
1. **Every product row says where it came from.** *Bought from* lists our own plant and every refinery; choosing a refinery shows its products as **product — refinery** (e.g. *Light Diesel Oil (LDO) — BPCL (Mumbai)*).
2. **The depot price is built from the purchase.** For a refinery product the form reads that refinery's price in the current cycle, takes the discount off and adds *Transport to depot*: refinery ₹55,200 − ₹1,500 + ₹2,000 = **depot ₹55,700**. A manufactured product just takes our own cost and discount.
3. **Own products can be created on the spot.** *Own product not listed?* creates the product in the central catalogue as part of the depot, so it is available everywhere afterwards.
4. **Delivery rates from the depot** can be entered for as many delivery points as needed; on a sale the quotation adds that depot → delivery transport on top of the depot price.
5. **Saved depots are listed** with each product, its refinery source, the depot price and the delivery rates.

**Checked:** in the running app, signed in as the admin — a depot was saved buying LDO from BPCL (Mumbai) with ₹2,000 inbound transport (depot price ₹55,700) and a manufactured *GEPL Special Solvent* at ₹41,000, with delivery rates Nagpur ₹4,500 and Pune ₹2,800. The saved depot, its two price lines and both routes reached the database; the depot list showed *Light Diesel Oil (LDO) — BPCL (Mumbai)* and *GEPL Special Solvent — manufactured here*; and a quotation for LDO delivered to Nagpur priced the depot at ₹55,700 + ₹4,500 transport (landed ₹60,901), i.e. the sale adds the depot → delivery freight. The test depot, its products, routes and the test account were removed afterwards.

---

# Version 3.8.3: tabs and modules react when the pointer moves over them

**What you saw.** Hovering a tab or module did nothing beyond a border colour change, so the navigation felt flat.

**What is changed.** Every navigation surface now has a hover animation: sidebar tabs slide 4px to the right with a soft indigo shadow, a light sweep runs across the tab and its emoji icon pops; the six module tabs on the Master screens lift 3px with a sweep and their title turns indigo; the mobile pills lift and scale slightly; and the sign-in / sign-up / reset tabs lift on hover. Everything is switched off when the visitor's system asks for reduced motion.

**Checked:** the app served the Master → Refinery rates route with the six module tabs and 17 sidebar tabs present, the new hover declarations were read back from the parsed stylesheet (tab lift, sidebar slide, sweeps, keyframes `navSheen` / `navPop`), resting state stayed `transform: none`, and no console errors appeared. The hover gesture itself could not be driven by the preview browser (it is signed out, and the click helper does not leave the pointer over an element), so the motion still needs a hand hover in the preview.

---

# Version 3.8.2: one product written two ways, and a refinery with no town, are merged

**What you saw.** The Refinery rates screen listed the same product twice (*FO* and *FURNACE OIL (MT)*) and the same refinery twice (*RIL* and *RIL (Jamnagar)*), with the prices split between the two lines.

**Why.** The price list writes a product as *FO* one fortnight and *FURNACE OIL (MT)* the next, and the catalog treated the packing tag in brackets as a different product. A company line saved without a town (*RIL*) was also kept beside the same company's town line (*RIL (Jamnagar)*).

**What is changed**
1. **FO and Furnace Oil are one product.** A unit or packing tag in brackets ("(MT)", "(BULK)") never makes a second product, and a meaningful code ("(VG30)") still keeps two bitumens apart. An existing duplicate is merged on load: the entry with more saved prices keeps its name, the other becomes an alias, and every saved price, route, transporter and refinery reference moves across.
2. **A refinery with no town joins its company's only town.** A bare company line beside exactly one town of that company is merged into it. When the company has more than one town the line is left alone, and *Fix duplicate refineries* still offers the choice.

**Checked:** reproduced the reported rows in a fresh database (products *FO* + *FURNACE OIL (MT)*; refineries *RIL* with no town + *RIL (Jamnagar)*) and loaded the app signed in as an editor. The cleanup ran on load and left a single *FO* product (the other's prices moved across) and a single *RIL (Jamnagar)* refinery (the bare line's ₹72,475 moved across); the rates table showed one *FO MT · 5 refinery prices* group and one RIL row, with no console errors. The test data was removed afterwards.

---

# Version 3.8.1: every refinery shows its city, even when the saved location only held a state

**What you saw.** Some refineries still appeared with no city name — for example a line whose saved location was a state (*Maharashtra*) even though its own name carried the town (*HPCL (Mumbai)*).

**Why.** The refinery list read the city from the saved location only, and stopped there when that location was a state or empty, so the town written in the refinery's own name was never used. The automatic cleanup had the same blind spot: it cleared a state-only location down to the company name, which dropped a town that was recoverable from the name.

**What is changed**
1. **The town is always found when the refinery names one.** The city is read from the saved loading point or any saved location; when none of them names a town, it is taken from the refinery's own name, its saved display name or an alias ("HPCL (Mumbai)" → Mumbai, "RIL Hazira" → Hazira, "HPCL Raipur" → Raipur). A name that is only the company ("RIL") still names no town and is never turned into a city.
2. **The cleanup now saves the recovered town.** On the next load an entry whose location was a state is written as its town (loading point, locations and name), so the city stays on the refinery instead of being lost. Companies added with no refinery yet keep no town by design.

**Checked:** in the running app — the city lookup now returns Mumbai / Hazira / Vadodara / Raipur for state-only locations with the town in the name, and still returns nothing for a company-only line and for a company placeholder; a state-only test refinery healed to loading = Pune, name = HPCL (Pune), and the test entry was removed afterwards; the Refineries page still lists the 17 refineries with their cities (Vadodara, Mumbai, Jamnagar, Vadinar, Mathura, Panipat, Bina, Visakhapatnam, Kochi, Raipur, Hazira, Patalganga, Chennai, Bathinda) and the quote page renders with no console errors. The signed-in screens could not be checked automatically because the preview browser is signed out.

---

# Version 3.8.0: sign-in is required for data, passwords are hashed, and the audit findings are closed

**What you saw.** A full security audit of the app found that the data API answered anybody who asked, that passwords were stored and compared as plain text, that a built-in Admin login existed inside the page, that the Master Recovery Key had built-in values, and that the server trusted the page for Admin-only edits.

**What is changed**
1. **Sign-in is required.** `GET /api/storage` and every customer/quotation route answer `401` without a valid sign-in ticket, so prices, customers and quotations are no longer readable by a visitor who has not signed in. The page itself, `/health` and `/public/*` stay open (the page is the sign-in screen). A visitor may still send a sign-up request or a password-reset request; those can only add a pending account or flag a reset.
2. **Passwords are salted scrypt hashes.** Existing plain-text passwords keep working and are replaced by a hash on that person's next successful sign-in — no forced reset, no lockout, no email. A hash is never sent to any browser, not even the Admin's.
3. **No built-in accounts or keys.** The `dmegepl` / `admin123` account the page used to create on load is gone, and *Forgot password* no longer accepts `GEPL2026` / `7256`; only `RECOVERY_PIN` (or a key saved in the app) counts.
4. **A reset request cannot choose a password.** The Admin types the new password when approving, so nobody can queue a reset on another person's account with a password of their choosing.
5. **The server enforces the Admin role.** Prices, refineries, transport rates, settings and branding are Admin-only writes; a sales user may write their own draft, their own quotations and the quotation counter. Quotation numbers only move forward.
6. **Smaller fixes:** CORS is same-origin unless `CORS_ORIGINS` is set; database certificates are verified by default (`DB_SSL_STRICT=false` only for a local self-signed database); `/health` answers `503 degraded` when the database is down; security headers are sent on refusals too; attempt counters are trimmed; the per-person quote cap can no longer push other people's quotations out of the list; a user named "admin" can no longer own the Admin's activity rows; the refinery map no longer throws on an undefined helper; the master Excel export escapes cell text that Excel would run as a formula (the audit CSV already did); and the role-preview toggle no longer shows a quote-only user as an editor.

**Checked:** 28 automated tests pass (`node --test test/auth.test.js`, `node --test --test-force-exit test/api.test.js`): hashing and salted output, legacy plain-text migration on sign-in, forged/expired tickets, scoped data, sign-up and reset restrictions, the first-account bootstrap, anonymous `401`s, non-admin master-data writes being ignored, and reset requests storing no password. In the running app the sign-in screen loads with no console errors and a wrong password is refused with "Invalid username or password". The signed-in screens could not be checked automatically because the preview browser is signed out — please sign in once and look at *User & Admin Options*.

**Operational notes:** set `SESSION_SECRET` and `SITE_PASSWORD` in Render; on a brand-new empty database the first account created becomes the Admin (do it immediately, or set `SITE_PASSWORD` first). Sign-in tickets last 30 days and are not revoked when a password changes — ask an Admin to switch an account off if a device is lost.

---

# Version 3.7.5: an upload never creates a refinery without a town, and one option adds a depot

**What you saw.** In Master File -> Refinery rates a line was named *RIL* with no state and no city, next to *RIL (Hazira)*, and there was no single place to add a depot with its products, prices and transport rate.

**Why.** An uploaded row whose refinery column held only a company name (*RIL* / *Reliance*) with no city — and no state either — was saved as a refinery of its own. With no state, **Fix duplicate refineries** had nothing to narrow to, so that entry could never be placed on a real town.

**What is changed**
1. **A row that names only a company creates nothing.** An upload needs a town: when the row has no city (or only a state) and matches no refinery already in your list, no refinery and no price is saved for it, and the upload summary says how many rows were skipped. A supply point with no town is only created when you add it yourself.
2. **One "Add a Depot" option** at the bottom of *Refineries & Supply Points*: depot name, city, state, its products with basic price & discount, and one transport rate (delivery point + rate). Saving writes the depot into your refinery list, its prices into the current rate revision, and the rate into *Transport rates*.

**Checked:** in the running app — *RIL* with no city and *HPCL | Gujarat* both create nothing, while *RIL (Hazira)* still creates RIL (Hazira); the depot form was filled and saved (depot + 1 product price + 1 transport rate appeared, the depot showed in the companies list) and the test depot, its price and its rate were removed afterwards, leaving your 17 refineries and 42 transport rates unchanged. An entry already saved without a town (like the *RIL* you saw) is not deleted automatically — remove it on the Refineries page and type its prices on *RIL (Hazira)*.

---

# Version 3.7.4: a refinery's place is only ever a town from your own sheet — nothing is guessed

**What you saw.** Refinery lines were still named after a state, and the notes talked about a town called *Asoj* that is not in your list.

**Where "Asoj" came from.** It was only an example in the test sheet used while checking the 3.7.3 fix (that sheet's *Ex.Locations* column read "Asoj, Gujarat"). It was never taken from your city/state list, and it is not saved in your refineries.

**What is changed**
1. **A state is never used as a refinery's town.** The town comes from your sheet's city column. A state in the location column is kept only in the refinery's *State* field. When the row's other location column names the town ("Vadinar, Gujarat"), or the refinery's own name does ("RIL Hazira"), that town is used. If there is no town anywhere, the refinery is shown by its company name only (*RIL*), never *RIL (Gujarat)*.
2. **Nothing is guessed.** The built-in company+state -> town table (HPCL + CG = Raipur, BPCL + Gujarat = Hazira, ...) and the "its products decide the town" rule are removed. A line with no town is only placed on a town that is already in your list, and only when exactly one such town exists in that state; otherwise it stays for you in **Fix duplicate refineries**.
3. **Existing entries** whose location is only a state are cleaned up the same way (the state stays in the *State* field, the name becomes the company name) and are offered in **Fix duplicate refineries** with the towns that really exist in your list.

**Checked:** in the running app — a location of "Gujarat" gives no city; a sheet row *RIL | Gujarat* creates **RIL** (no city, state Gujarat), *RIL | Hazira, Gujarat* creates **RIL (Hazira)**, *Nayara | Vadinar, Gujarat* creates **Nayara (Vadinar)**; the duplicate finder with *RIL (Hazira)* + *RIL (Gujarat)* offers Hazira, and a *BPCL (Gujarat)* line with no BPCL town in Gujarat is left for you to choose. Your saved refinery list (17 entries) is unchanged. The signed-in screens could not be checked automatically because the preview browser is signed out.

---

# Version 3.7.3: a refinery is never named after a state — the price list's own town is used

**What you saw.** In Master File -> Refinery rates -> New / Edit revision a line was named after a state (*RIL (Gujarat)*) next to the real town (*RIL (Hazira)*), so it was unclear where a typed price belonged.

**Why.** Two reasons.
1. A price list writes the state in the *Source-Location* column and the town in *Ex.Locations* ("Gujarat" / "Hazira, Gujarat"). The reader only used the first column, so a row that had only a state became a refinery called "RIL (Gujarat)".
2. 3.7.2 does not guess a state when the company has more than one town there (RIL in Gujarat = Jamnagar and Hazira), so that entry stayed.

**What is changed**
1. **Uploads use the town from the same row.** When the location column holds only a state, the other location column of that row ("Ex.Locations" -> "Asoj, Gujarat") is used, so the refinery is saved as IOCL (Asoj) / RIL (Hazira), never as a state.
2. **Existing state-named entries are placed by their products.** When the refinery-town table cannot decide (two towns in the state), the products saved under the state name decide: a "RIL (Gujarat)" line priced for C9 belongs to RIL (Hazira) because Jamnagar does not sell C9. It is merged automatically (with the usual green banner and Undo); if its products belong to more than one town it is still left for **Fix duplicate refineries**.
3. Saved prices move to the kept refinery; the manual price editor then lists every refinery by its town only.

**Checked:** reproduced first (a row with "Gujarat" + "Hazira, Gujarat" produced RIL (Gujarat) next to RIL (Hazira)), then after the fix the existing entry merged into RIL (Hazira) with its ₹80,000 price kept and a fresh upload of the same sheet created IOCL (Asoj) with no state name anywhere in the editor.

---

# Version 3.7.2: no more lowercase ids in the price editor, state-named refineries become the real town, HPCL Maharashtra merges into Mumbai

**What you saw.** In Master File -> Refinery rates -> New / Edit revision, some lines were written in small letters (*bpcl-gujarat*, *hpcl-cg*, *iocl-gujarat*) with no company badge, and HPCL was listed twice (*HPCL (Maharashtra)* and *HPCL (Mumbai)*).

**Why.**
1. Those lowercase lines are **saved prices whose refinery is no longer in the refinery list**. Older versions of the repair/merge removed a refinery entry (the one the sheet reader had named after the state, e.g. "BPCL (Gujarat)") but left its prices behind. The price editor copies every price of the latest revision, and for a refinery it cannot find it printed the internal id instead of a name. The prices were real (72,770 / 75,616 / 73,876) but the calculator could not use them, and the city entry (BPCL (Hazira)) stayed empty.
2. HPCL (Maharashtra) was not merged by itself when HPCL also had another Maharashtra town in the list (so "which one?" was not clear), and nothing used the fact that HPCL's refinery in Maharashtra is Mumbai.

**What is changed**
1. **Prices left on removed refineries are found and moved to the real refinery**, automatically when an editor/admin opens the app, with the green *Cleaned automatically ... Undo* banner. The id is read as company + place ("bpcl-gujarat" = BPCL + Gujarat): it goes to the company's only refinery town in that state (BPCL in Gujarat = Hazira). If the company has several towns in the state, the one that is its real refinery town is used (see table). If the company is in your list but that town is not, the town is added (hpcl-cg -> **HPCL (Raipur)**, iocl-gujarat -> **IOCL (Koyali)**) with the price on it. A company that is not in the list at all (for example after *Delete All Refineries*) is never brought back, and a company name that is not recognised is never guessed. If the refinery already has its own price for the same product and date, the refinery's own price is kept.
2. **Entries named after a state are renamed to the real town** when no town of that company is listed in that state, and merged into the town when one is: HPCL (Maharashtra) -> HPCL (Mumbai) (also when HPCL (Pune) is listed), HPCL (CG) -> HPCL (Raipur). The refinery-town table used: IOCL Gujarat = Koyali, Uttar Pradesh = Mathura, Haryana = Panipat, West Bengal = Haldia, Bihar = Barauni, Odisha = Paradip, Chhattisgarh = Raipur; BPCL Maharashtra = Mumbai, Kerala = Kochi, Madhya Pradesh = Bina; HPCL Maharashtra = Mumbai, Andhra Pradesh = Visakhapatnam, Rajasthan = Barmer, Chhattisgarh = Raipur; Nayara Gujarat = Vadinar; MRPL Karnataka = Mangalore; NRL Assam = Numaligarh; HMEL Punjab = Bathinda. A state with two refinery towns of one company (RIL in Gujarat = Jamnagar and Hazira) is **not** guessed: it stays in the dialog.
3. **Nothing shows a raw id any more.** A price whose refinery cannot be placed shows a proper name ("RIL (Gujarat)", "Xyz Gujarat"), the company badge when the company is known, and an amber **not in refinery list** mark. The same names are used in the compare view and in the Excel export. The yellow warning at the top of the editor says how many refineries have saved prices but are missing from the list.
4. **Master File -> Refineries -> Fix duplicate refineries** now also lists (a) *Named after a state, not a place* (with a tick box and the new name) and (b) *Saved prices whose refinery is missing* with a drop-down per line (pre-selected when the app is sure, empty when you must choose, or "leave as is"). The button counts all of these. Undo works for everything.

**Checked:** new test *orphans_e2e* (28 checks) built from your screenshot (bpcl-gujarat 72,770 / hpcl-cg 75,616.3 / iocl-gujarat 73,875.57, HPCL Maharashtra + Mumbai + Pune): finder, proper names and warning in the editor, automatic cleanup, prices on the right refineries, older revisions, Undo, dialog choices, "Delete All" safety, viewer safety. Duplicate test now 61 checks (HPCL Maharashtra -> Mumbai; RIL Gujarat with two towns still left for you). Every earlier suite rerun and passes. Server files are unchanged.

**Deploy note.** Copy ALL files, commit and let Render redeploy. No database change. Sign in as Admin/Editor and open Master File -> Refineries once: the cleanup runs and saves by itself and shows the green banner. Any price it could not place stays visible with the amber mark; use *Fix duplicate refineries* to choose where it goes (or remove the line in the editor).

---

# Version 3.7.1: repeated refineries are now cleaned up by themselves (with Undo)

**What was wrong.** After 3.7 your list still showed "Reliance Industries (Gujarat)" with a price and three empty copies ("Reliance Industries (Hazira)", "RIL Hazira", "RIL MH HAZIRA"). Two reasons:
1. 3.7 only merged repeats when someone pressed **Fix duplicate refineries**. Repeats that already existed were not merged on their own.
2. The finder had four blind spots, all visible in your screenshot: (a) it would pick "Reliance Industries" as the name to keep when no entry was literally called "RIL"; (b) a state-named entry (Gujarat) found no home when the Hazira entries had a wrong state saved ("Maharashtra"); (c) "RIL MH HAZIRA" was read as the city "mh hazira"; (d) entries with no location at all had no city to compare.

**What is changed**
1. **Safe repeats are merged automatically** the first time an editor/admin opens the app (or the Refineries page). Safe means: the same company in the same city, written in different ways; a state-named entry ("Reliance Industries (Gujarat)", "BPCL (Gujarat)") when that company has exactly **one** city in that state; and company names written in long or odd forms (Reliance Industries, RIL MH HAZIRA, HPC) renamed to one short name (RIL, HPCL, BPCL, IOCL, HMEL, CPCL, MRPL, NRL, ONGC). All saved prices (every date) move to the refinery that is kept; if both had a price for the same product and date, the price on the kept refinery wins. Old names stay as aliases, so uploads that still use them find the right refinery. Saved quotations are not touched.
2. **A green banner tells you what was done** ("Cleaned automatically: 3 repeated refineries were merged (1 saved price moved) ...") with **Undo** and **OK**, on Master File -> Refineries and on top of the manual price editor. Undo puts everything back and the auto-merge stays off until the page is reloaded.
3. **Unclear cases are left for you.** "HPCL (Maharashtra)" when HPCL has both Mumbai and Pune, or two different companies in one city, or one company in two cities are never merged by themselves; they stay under **Fix duplicate refineries (N)** where you choose. Users who can only view prices never change anything.
4. **Finder fixes** for (a)-(d) above. The state is now taken from the city (Hazira = Gujarat) before the saved state, "MH HAZIRA" reads as Hazira, an entry with no location takes its city from its name ("Reliance Industries (Hazira)" -> Hazira), and the short name to keep defaults to RIL / HPCL / ... even when no entry uses it yet.
5. **PDF price lists:** locations like "RIL -MH (JAM)", "RIL -CG (JAM)", "NAYARA- (JAM)" no longer create junk refineries such as "RIL MH JAM (-MH (JAM))". "Jam" is read as Jamnagar, so these join the existing RIL (Jamnagar) / Nayara (Jamnagar). The two identical RIL furnace-oil lines in one PDF (MH and CG, both 74,190) are therefore stored once.

**Checked:** duplicate test now 60 checks, including four different data shapes of your screenshot (plain, wrong stored state, no location, no company short name) all ending in ONE "RIL (Hazira)" with the 72,475 price, the banner, Undo that stays undone, the HPCL Maharashtra case left alone, different companies untouched and a viewer account unchanged. Every earlier suite rerun and passes (calculator 42, cards 23, editor 15, images 24, GEPL 32, bitumen 11, upload 43, liquid 20 / 16 reduced motion, isolation 124, UI isolation 42, login 6, role 8, live 4, auth 34). Server files are unchanged.

**Deploy note.** Copy ALL files, commit and let Render redeploy. No database change. Sign in as Admin/Editor once and open Master File -> Refineries: the cleanup runs and saves by itself and shows the green banner. If you saved a revision dated after 1 Dec from an earlier wrong upload, delete it in Master File -> Refinery rates.

---

# Version 3.7: refineries no longer repeat, "Fix duplicate refineries" tool, liquid-colour product icons

**Why refineries were repeating (HPCL (Mumbai), HPCL ((mumbai)), HPCL (Maharashtra), HPC (Mumbai), BPCL (Gujarat), Reliance Industries (Gujarat) ...).**
1. A price sheet writes the location as "City, State" (for example *Mumbai, Maharashtra*). The reader made a refinery for **every word between the commas**: one for the city and one for the state, and it put the **price on the last one, the state**. So "HPCL (Mumbai)" stayed empty and "HPCL (Maharashtra)" got the price. Same for *Raipur, CG* -> "HPCL (CG)".
2. Older uploads stored some locations with brackets, which later showed as "HPCL ((mumbai))" and "BPCL Hazira ((hazira))".
3. The same company was spelled differently in different sheets (RIL / RIL MH HAZIRA / Reliance Industries, HPCL / HPC, Vizag / Visakhapatnam), and each spelling became a new refinery.
4. Every extra refinery also adds an empty "Enter price" line in the manual price editor, which is what made it look so repeated.

**What is changed**
1. **One refinery = one company + one city.** The state is kept only as a note on the refinery (used to place it on the map). Brackets are ignored. RIL = Reliance = Reliance Industries = RIL MH HAZIRA; HPC = HPCL; BPC = BPCL; IOC = IOCL; Vizag = Visakhapatnam; Bhatinda = Bathinda. HMEL stays its own company. If the same refinery already exists (in any spelling) the line uses it instead of creating a new one, and a half-cleaned old name ("HPCL ((mumbai))") is cleaned when it is used. A sheet that gives only a state (for example IOCL, "Gujarat") still makes "IOCL (Gujarat)", because it names no city; the merge tool below can fix that one.
2. **New: Master File -> Refineries -> "Fix duplicate refineries (N)".** It lists, with every saved-price count, (a) the same refinery written twice, (b) refineries named after a state, with the cities they most likely belong to, and (c) the same company spelled in different ways. Everything is ticked by default, you can untick, pick which one to keep, or merge any two refineries yourself. Nothing changes until you press the button. **Every saved price (all dates) moves to the refinery you keep**; if both had a price for the same product and date, the price on the refinery you keep is used. Old names stay as aliases, so an upload that still uses them finds the right refinery. Saved quotations are not touched. **Undo** is available right after merging (until you reload).
3. The same tool is offered inside **Master File -> New / Edit revision** (a yellow notice appears when refineries repeat), and the open editor follows the merge.
4. **Auto-repair fix:** the repair that removes exactly identical refineries (same company and city) used to delete one without moving its saved prices. It now moves them. It also cleans brackets, so "HPCL ((mumbai))" merges with "HPCL (Mumbai)" by itself.
5. **Liquid-colour icons.** Every product chip (and the product headings in the price editor and in Master File -> Current prices) shows a small vial with the real colour of that liquid and a gentle animation: HSD straw yellow, LDO deep amber, base oil golden, sulphur bright yellow, solvent C9 pale straw, SKO/hexane/toluene/xylene/benzene/MTO clear with rising bubbles, furnace oil / LSHS / slope oil dark brown-black, bitumen black and glossy with a slow shine. Thin liquids swirl faster than thick ones, the liquid speeds up when you hover, the chosen product sloshes once, and nothing moves for people whose device is set to "reduce motion". A product the app does not know gets the colour of its type.

**Checked:** new duplicate test (48 checks: sheet reading, creation, the six groups of your screenshot, merge, clash rule, undo, editor, auto-repair) and liquid test (36 checks, also with reduced motion), plus real-layout screenshots; GEPL test (32) updated to the new clean refinery names; every earlier suite rerun and passes (calculator 42, cards 23, editor 15, images 24, bitumen 10, upload 43, isolation 124, UI isolation 42, login 6, role 8, live 4, auth 34). Server files are unchanged.

**Deploy note.** Copy ALL files, commit and let Render redeploy. No database change. Existing repeats are not merged by themselves (apart from exact copies): open Master File -> Refineries -> "Fix duplicate refineries" once and press the button. If you saved a revision dated after 1 Dec from an earlier wrong upload, delete it in Master File -> Refinery rates.

---

# Version 3.6: separate Margin and Discount cards, Cash option for credit days, price editor grouped by product

1. **Calculator: Margin and Discount are two separate cards** (5. Margin, 6. Customer Discount), each with its own title, box and "Optional / +₹… / −₹…" badge. The six cards sit three per row on a wide screen (two on a tablet, one on a phone), so nothing is cut off any more. Typing in one never touches the other. Both stay optional. The formula is unchanged: customer rate = our price + margin − discount + transport (+ credit cost).
2. **Credit days: Cash option.** The box shows the default (30) as the placeholder, with a hint under it. A **Cash** button puts 0 days in the box (a cash sale: no credit cost); tap it again to go back to the default. Typing 0 does the same. The big result says "Cash sale (no credit cost)" instead of "0 days". Quotations already said "100% advance before dispatch" for 0 days.
3. **Manual price entry (Master File → Refinery rates → New / Edit revision) is now grouped by product:** the product name once ("Furnace Oil (FO) MT · 10 refineries · 6 of 10 priced") and every refinery that sells it listed under it, with previous basic, new basic, change, refinery discount and our price. Search still finds a refinery or a product, "only lines without a price" still works, and the price boxes are wider.
4. **Upload preview: newer saved revision warning.** If a saved revision is newer than the newest date in the file you are uploading (for example one left behind by an earlier upload of the same sheet made with the old version), the preview says so, because that newer revision keeps being the current price for the lines it contains.
5. "N days old" now counts whole days (7 days 16 hours = 7 days old; it used to round up to 8).

**Checked:** margin/discount/cash test (23 checks) and product-grouped editor test (15 checks) with real layout CSS; GEPL sheet test 32 checks; all earlier suites rerun and pass.

**Deploy note.** Copy ALL files, commit and let Render redeploy. No database change.

---

# Version 3.5: sheets with several dates side by side, the newest date is the current price, old prices and dashes are flagged

**What was wrong.** The upload reader of a sheet like *GEPL_Prices_Upload.xlsx* (one "Basic Price | Discount" pair per date: 16 Sep, 1 Oct, 16 Oct, 1 Nov, 16 Nov, 1 Dec) read only the **first** pair (16 Sep) and stamped it with today's date. So C9 was taken from September (80,000) while the 1 Dec column said 65,000. Separately, when a refinery had no price in the newest revision, the calculator quietly used the newest older price and never said so.

1. **Every date becomes its own revision.** A sheet that keeps several dates side by side is split into one revision per date (6 in your sheet). The newest date is the current price. Older dates are saved as price history. Dates are found in the row above the headers, or in the header text (*Basic 01-Dec-2026*, *16.11.26*, Excel date cells).
2. **Old price warning.** When a refinery has no price in the newest revision, the last price it had is still used (as before) but the app now says so, in plain words: *No new price in the 01 Dec 2026 revision. Using ₹1,44,000 from 16 Sep 2026 (83 days old).* It shows on the refinery card, in the big result, in the breakdown, and in Master File → Current prices (amber row with the date). From 30 days old the warning is red. The warning is never written into the customer text, PDF or email.
3. **A dash is a dash.** A "–" (or an empty cell, or an Excel zero that shows as "–") in the Discount column means "no new discount". It is shown as "–" everywhere, and the price is worked out with the **last discount that was given** (marked: *Discount shows "–" … Using the last discount, ₹31,000, from 16 Oct 2026*). If no earlier discount exists, the discount is simply none and nothing is flagged. A dash in the Basic column means the refinery has no price for that date, so the last price is used (point 2).
4. **A real zero is different from a dash.** In the Master File editor, leave the discount box empty (shows "–") for "no new discount: use the last one", or type **0** for "no discount". Same on the refinery page. A discount you type in the calculator always wins and clears the warning.
5. **Upload preview.** For a multi-date file it says how many dates it found, lists the lines the newest date does not price (with the old amount, its date and age) and the lines whose discount is a dash, shows the newest date first, and keeps the older dates in a closed block ("saved as price history"). Nothing is saved until you click Save.
6. **Master File → Current prices** now shows the effective price of every refinery line (newest price, with carried ones highlighted) instead of only the lines that happen to be in the newest revision.
7. **Saved quotations** keep an internal note (`priceNote`, `priceFromDate`) when they were built on an old price or a carried discount.
8. **Fix (found by the new test):** a row that names only a brand (for example just *HPCL*) with its own location (*Vizag*) could be merged into another HPCL refinery through the alias *HPCL*. A bare brand now never matches by name or alias; the location decides.

**Your sheet, checked:** 25 lines have a real 1 Dec price. **7 lines have no 1 Dec price and would use an older one:** BPCL Kochi MTO 144,000 (16 Sep), HPCL Visakhapatnam MTO 144,000 (16 Sep), IOCL Gujarat FO 73,876 (16 Sep), BPCL Hazira FO 88,762 (1 Nov), BPCL Hazira LSHS 93,356 (1 Nov), BPCL Mumbai Hexane 114,000 (16 Sep), HPCL Mumbai Hexane 114,000 (16 Sep). **1 line (BPCL Bina MTO)** has a "–" discount on 1 Dec and would use 31,000 from 16 Oct. Please check these with the refineries.

**Deploy note.** Copy ALL files (`server.js`, `crm.js`, `auth.js`, `index.html`, `public/`), commit and let Render redeploy. No database change. Prices already saved are not changed; upload the sheet again to bring in all the dates (same-date revisions are merged, nothing is duplicated).

**Checked:** 31 browser checks with the real GEPL sheet (all six dates, C9 = 65,000, the 7 carried lines, the dash lines, warnings on the calculator and Master File, clean customer text); all earlier suites rerun and pass (formula 42, pictures 24, upload and PDF 43, customers and roles 124 + 42 + 8 + 6 + 4, auth 34).

**What this version does NOT do (please read):**
- Whether a zero that Excel shows as "–" is read as a dash relies on the formatted text of the cell (SheetJS). It was tested with the exact cell formats of your file but **not with the real SheetJS library in a browser** (not available in the test environment). Check the preview after the first upload: C9 should show "–" under Refinery discount and 65,000 as Basic.
- The app does not stop a quotation made on an old price; it warns. Decide your own limit (the warning turns red at 30 days).

---

# Version 3.4: "our price" after the refinery discount, separate margin and customer discount, rate with and without GST, uploads read the discount (Excel, CSV, PDF, pictures)

**The formula the app now follows**

1. `Basic price − Refinery discount = Our price` (example: 1,20,000 − 30,000 = 90,000)
2. `Our price + Margin − Customer discount + Transport = Customer rate` (before GST)
3. `Customer rate × 1.18 = Customer rate with 18% GST` (the GST percentage is still the one in Settings)

Margin and Customer discount are added on top of **our price** (the 90,000), not on the basic price. Both are plain boxes on the calculator ("5. Margin & Discount"); leave a box empty for none. The old "No Discount / Max Discount" switch is gone: the refinery discount from the price list is always used, and a discount you give the customer is typed by hand. (Until now the Settings switch *Refinery discount* defaulted to *No discount*, which is why the discount was being ignored. That switch no longer exists: the discount in the price list is always applied.)

1. **Calculator.** The big result shows the customer rate **without GST** and **with GST** (and the GST amount). The tiles show the whole chain: Basic, − Refinery discount, = Our price, + Transport, + Margin, − Discount, + Credit cost, = Customer rate. The working breakdown lets you correct the refinery discount of one refinery for this quote only. A red warning appears if the customer rate falls below our price + transport. Customer-facing text, PDF and email show only the customer rate (with and without GST): never the basic price or the refinery discount.
2. **Master File.** *15-Day Refinery Rates* lists Basic | Refinery discount | **Our price** everywhere (current prices, comparing two revisions, editor with a live "Our price" column that recalculates as you type).
3. **Uploads read the discount.** The reader looks for a Discount column (names like *Discount*, *Company Discount*, *Disc*, *Rebate*, *Scheme*, *Discount to us*; a minus sign is ignored, so −30,000 is read as 30,000). If the file has no Discount column but has a **Net price / Our price / Price after discount** column, the discount is worked out as Basic − that column. The old limit that ignored discounts above 15,000 is gone. *Total*, *GST* and *Difference* columns are no longer mistaken for the basic price. A discount that is not smaller than the basic price is ignored. The **Check these prices** screen shows Basic | Refinery discount | Our price | Our price vs previous, and an amber note if **no discount was found** in the file, so a missing discount is never silent.
4. **Pictures and scanned PDFs (new).** JPG, PNG, WebP, BMP and GIF are accepted on every upload box. The picture is read with text recognition (OCR, tesseract.js) inside the browser, then goes through the same table reader, the same preview and the same discount / our-price logic. Small screenshots are enlarged, dark-mode screenshots are inverted, and table grid lines are erased before reading (otherwise the numbers come out garbled); merged cells such as one product covering several refineries are carried down like in Excel. PDFs with no selectable text (scans) are read the same way, up to 6 pages. **Text recognition can misread digits, so the preview always carries a note asking you to check every price against the original.** The reader library is loaded from the jsDelivr CDN (`tesseract.js@5.1.1`) the first time it is needed, so this feature needs an internet connection; to host it yourself, put `tesseract.min.js` in `public/vendor/tesseract/` and the app uses that copy first.
5. **Fix: uploads no longer create a duplicate refinery.** A refinery written as in your own name or alias (for example *IOCL Koyali* for the catalog entry *IOCL (Vadodara)* with the alias *IOCL_KOYALI*) is now matched ignoring spaces and punctuation. Before, it could be added as a second refinery *IOCL (Koyali)*, which then had no transport routes.
6. **Benchmark prices.** When a refinery has no price of its own and another company's price is used as a guide, that borrowed price carries no discount (the discount belongs to our dealings with the other refinery).
7. **Saved quotations.** New quotations store basic, refinery discount, our price, margin, customer discount, rate and rate with GST. Quotations saved by an older version are recalculated with the new formula when you click **Revise**, and the app says so.

**Credit cost.** If you have an interest / credit-days setting, the credit cost is still added into the customer rate as before (your formula did not mention it). To exclude it, set the interest rate in Settings to 0.

**After deploying, check your saved prices.** Open Master File → 15-Day Refinery Rates: the *Refinery discount* column holds whatever earlier uploads managed to read (often 0). Upload the price list again with its discount (or type the discounts in the editor); the *Our price* column shows the result at once.

**Deploy note.** Copy ALL files (`server.js`, `crm.js`, `auth.js`, `index.html`, `public/`), commit and let Render redeploy. No database change. The live site keeps working with the old version until you deploy.

**Checked:** 42 browser checks of the new formula and uploads; 24 browser checks of picture and scanned-PDF upload (text recognition simulated with results from the real Tesseract engine, see below); all earlier suites rerun (uploads 43, roles 8, bitumen 10, cold start 5, login 6, per-user customers 42 browser + 124 server checks on PostgreSQL 16, auth 34).

**What this version does NOT do (please read):**
- Picture reading was tested here with the real Tesseract engine's output, but **tesseract.js itself running in a browser could not be run in the test environment**. Try one picture on the live site and compare the preview with the original before relying on it. Straight, sharp, well-lit pictures work best; a tilted or blurry phone photo may miss prices, or lose a digit (the preview is where you catch that).
- Your own *Price List* PDF has no discount column (it holds basic, GST, total and difference), so uploading it gives discount 0 and the amber note. Add a Discount column (or a Net price column) to the file to bring the discount in.

---

# Version 3.3: every user has their own customers (user A never sees user B's customers)

**What changed for you.** When a Sales user signs in they now see only the customers they created (and the quotations, emails, rate history and activity that belong to those customers). Another user's customers are not shown anywhere: not in Customer Master, not in Quotation History, not in Rate History, not in the customer drop-down of the quotation screen, and not in the Quote History / Saved Quotes lists. The **Admin sees everything**, with an **Owner** column and an **Owner** filter, and can move a customer to another user (**Change owner** on the customer page).

1. **The rule is kept by the server, not by the page.** Before this version a request only said "I am user X" and the server believed it. Now the sign-in (`/api/auth/login`) hands the page a signed *session ticket*, the page sends it with every request, and the server checks the signature and looks the person up in the saved user list each time. A normal user who tries another person's customer (even by typing its id) gets "not found"; a user who is switched off or demoted loses access immediately. New file: `auth.js`.
2. **Owners.** Every customer has an owner. Customers that already exist become owned by the person who created them. Customers with no known creator are **Unassigned**: only the Admin sees them, until the Admin gives them to somebody (Customers → Owner filter *Unassigned* → open the customer → **Change owner**). This one-time step runs by itself the first time the new `server.js` starts; it does not delete or change anything else.
3. **Two users may keep the same company.** As you chose, user A and user B can each have their own copy of the same company (same GST number). A GST number or name is only checked against the *same user's* customers, so a duplicate warning never reveals that another user has the company. The Admin can see both copies (with their owners).
4. **Other things that were private only on paper are now private too.**
   - The shared data call (`/api/storage`) no longer sends other people's passwords, password-reset requests, saved quotes or quote log lines to a normal user. A normal user's page can no longer overwrite another person's entries, change roles or passwords, or approve its own sign-up; the only things a visitor can still do are *ask for an account* and *ask for a password reset*.
   - The calculator's in-progress draft (customer name, address, GST, rates) is now saved **per person**, so it no longer shows up on somebody else's screen.
   - When a different person uses the same browser, the previous person's quotes, quote log and draft are removed from that browser.
5. **Forgot password with the Master Recovery Key is checked on the server.** The keys are no longer inside the page where anybody could read them. Behaviour for you is the same (right key: instant reset; wrong key: the request goes to the Admin). Optional: set `RECOVERY_PIN` in Render to replace the built-in keys with one of your own.
6. **Signing in again after a page refresh is no longer needed.** After a refresh the page asks the server who the saved ticket belongs to and carries on; if the ticket is not valid (expired, account switched off) it shows *Please sign in again*. A request that was started before sign-in can no longer sign somebody out afterwards.

**Everyone signs in once more after you deploy** (the old sessions have no ticket). The page says so with a short message.

**Deploy note:** copy ALL files (`server.js`, `crm.js`, `auth.js` (new), `index.html`, and the `public/` folder), commit, and let Render redeploy. Make sure Render's *Build Command* is `npm install`. New optional environment variables (Render → Environment):

| Variable | What it does |
|---|---|
| `SESSION_SECRET` | **Recommended.** Any long random text. Signs the sign-in tickets. If you do not set it, the server derives a key from `DATABASE_URL` / `SITE_PASSWORD`, which means everyone has to sign in again whenever you change the Neon password. |
| `RECOVERY_PIN` | Optional. Replaces the built-in Master Recovery Keys (`GEPL2026`, `7256`) with your own key. |

**Checked:** 34 checks of the new `auth.js`; 124 server checks on a real PostgreSQL 16 database (user A / user B / Admin / signed-out visitor / forged and expired tickets, an upgrade from the old table layout, reassigning, duplicates, saved quotes, activity, rate history, stats, e-mail records, storage hardening, switched-off accounts); 42 browser checks (A and B on the same computer, refresh, Admin Owner column and filter, reassign, forgot password, old session without a ticket); and the earlier suites (PDF upload 43, sign-in 6, role switch 8, bitumen repair 10, cold start 5, database hint 1) all still pass.

**What this version does NOT do (please read):**
- The shared **price data** (refinery rates, transport rates, catalog, settings) is still one shared set that any signed-in user's page can send back to the server, exactly as before. Only customers, quotations, emails, activity, saved quotes, passwords and drafts were made private. Making price data admin-only is a separate change that I can do next.
- While the Admin is **previewing** a User view (the role switcher), the page is still the Admin's, so it still receives all customers. To see exactly what user A sees, sign in as user A.
- The Master Recovery Keys are known to whoever knows them (they were readable in the old page, so treat them as known). Set `RECOVERY_PIN` to a new value to stop the old ones working.
- Reset the Neon password you pasted earlier in this chat and update `DATABASE_URL` on Render.

---

# Version 3.2: price lists can be Excel, CSV or PDF (and a bitumen / product-matching fix)

1. **One upload that reads whatever you give it.** Every upload button (Upload file, Smart Upload, drag and drop on the rates box, Transport and Transporters uploads) now accepts `.xlsx`, `.xls`, `.csv`, `.tsv`, `.txt` and `.pdf`. The file is turned into rows of cells first, then goes through the same "Check these prices / Save these rates" screen as before. Nothing is saved until you click Save, and only an Admin can upload.
   - **PDF:** the page is read by layout with pdf.js (included in `public/vendor/pdfjs/`, no internet needed). Table lines are detected, merged cells (for example one *LDO* cell covering 8 refineries) are filled down the way Excel does it, multi-page tables are joined and repeated headers are removed. Your `PRICE_LIST_FUELS_new_1.pdf` reads as 18 priced rows with *Prices effective 16 Nov 2026*; the "0.00" rows are left out, like in the Excel flow.
   - **CSV / TSV / TXT:** comma, semicolon, tab, `|` or 2+ spaces are detected automatically; Excel's `sep=;` line, quotes, UTF-8 / UTF-16 / Windows-1252 text and numbers like `1,07,720.50` are understood.
   - **What it will not read:** scanned PDFs and photos (they contain no text; the app says so and imports nothing), password-protected PDFs, Word/PowerPoint files. A short message explains each case.
   - **Always compare before saving.** PDFs are read by layout, so the preview shows an amber note asking you to check the numbers. PDFs without table lines work too, but merged cells can then land on the wrong row, so check those twice.
2. **Product-matching fix (found while testing the PDF).** Names like `BIT (BULK) 80/100 (VG 10)`, `BIT (BULK) 60/70 (VG 30)` and `BIT (BULK) (VG 40)` all got the same internal id (`BULK`), so only one of the three prices survived the save. Same for `FURNACE OIL (MT)` and `RIL FURNACE OIL (MT)` (id `MT`). Fixed in two ways: new products always get an id that is unique inside the import, and a name now finds the product already in your list when the bracketed code matches (`(VG 10)` finds *Bitumen VG-10 (VG10)*) or when it differs only by a unit tag (`FURNACE OIL (MT)` finds *Furnace Oil (FO)*). If a name matches nothing, a new product is added as before.
3. **Units from the price list.** A `UNIT` column (for example `RS/KL`) is now used when a new product is created, so LDO and MTO are created as KL, not MT.
4. **Sign-in no longer gives up after 8 seconds.** On Render's free plan the server goes to sleep and takes up to a minute to wake, so the old sign-in showed *"Cannot reach authentication server"* even with the right password. Sign-in now waits up to 70 seconds, retries while the server or database is still starting, and shows *"still starting up"* / *"did not answer in time"* messages that say what is happening. A wrong password is still answered immediately.
5. **"Back to Admin" can no longer be lost.** While an Admin previews the Edit or Quote view, a bar at the bottom of the screen always shows **Back to Admin**. The preview is never saved, so refreshing the page also returns to Admin.
6. **The real reason the database is not connected is now shown.** `/health` (also `/api/health`) adds a plain-words `dbHint` when the database is not ready, for example *Neon rejected the database password...* (the usual result of changing the Neon password without updating `DATABASE_URL` on Render). The Customer screens and the "Could not save to the cloud" message show this hint instead of "retry in a few seconds". No password or connection string is ever shown.
7. **Damaged bitumen / product data is repaired automatically.** If your catalog already contains products that share one id (the three `BIT (BULK) ... (VG 10 / VG 30 / VG 40)` rows saved by an older build), the page merges them into the existing *Bitumen VG-10 / VG-30 / VG-40* products, gives any other duplicate its own id, and removes the prices that were saved under the shared id (they could not be trusted). It shows a message; upload the latest price list again and all three bitumen grades save with their own prices. Product names such as `VG 10` now also match a product whose name is just that code.
8. **Customer screens explain themselves.** Reading customers is retried while the server wakes up. If it still fails, the message says whether the server is asleep/offline, or running with its Neon database not connected (with the reason when the new `server.js` is deployed).
9. **Database connection helper.** `npm run check-db` (file `check_db.js`) reads `DATABASE_URL` from your `.env`, tells you in plain words what is wrong with it (placeholder password, quotes, missing `?sslmode=require`, symbols in the password, wrong user) and then tries a real connection to Neon. The password is never printed. The server now also forgives common paste slips (quotes, spaces, the `psql '...'` prefix) and writes a line `Database target: host=... db=... user=...` to the Render Logs on start.
10. **Customers survive Render's cold start and a wrong saved server address.** Reading customers now keeps trying for up to about a minute while a sleeping Render server wakes up (with a "Waking up the server" message). If an old *API Base URL* (for example `http://localhost:3000` from testing) is saved in the browser and does not answer while this website's own server does, it is removed automatically at start and whenever a Customers request needs it. The error message now names the address the page is talking to.

Checked: 43 browser checks (real PDF, 5 other PDF layouts, 3-page PDF, 6 CSV/TXT variants, 7 refusal cases, save and re-upload, no console errors) plus the earlier server and screen checks. The real `.xlsx` binary reader (SheetJS) was not changed, but it could not be run in the test sandbox, so please try one Excel file after you deploy.

**Deploy note:** copy ALL files of this folder (server.js, crm.js, index.html and the new `public/` folder), not only index.html, then commit. In particular `server.js` carries the database-reason messages. Commit the new folder `public/vendor/pdfjs/` (3 files, 1.8 MB) with the rest. If those files are missing the page falls back to loading pdf.js from jsDelivr, which needs internet.

---

# Version 3.1: two fixes (upload of the wrong file type, no-database message)

1. **Uploading a PDF (or Word file, picture, empty file) as a price list.** The Excel importer used to read a PDF's raw bytes as if it were a table, which produced a "header mapper" with one column called `%PDF-1.5` and everything else ignored. Now every upload path (Smart Upload, sidebar *Upload .xlsx*, drag and drop on the rates box, Transport and Transporters uploads) first looks at what the file really is. A PDF, picture, Word/PowerPoint/zip file, binary junk or an empty file gets a clear message and nothing is imported. Real `.xlsx`, `.xls` and `.csv` files go to the normal reader exactly as before. Only the start of `uploadMaster` changed (one added line plus the new checking function next to it).
   - The file chooser only lists Excel/CSV files, which is why a PDF does not show up in your Downloads folder when you click Upload. That is expected: the importer cannot read PDFs. Dragging a PDF onto the page used to bypass the chooser; now it gets the message instead of garbage.
   - **A PDF price list still has to be converted to Excel first.** Reading PDF circulars directly would need a PDF reader built around your actual PDF layout. Send me the PDF and I can add that.
2. **"This section could not load. Customer features need the Neon database."** This message means the server you are running has no `DATABASE_URL`. It is now a step-by-step panel (Render and VS Code versions) with an "I've done this, check again" button that works without reloading the page. The calculator, price lists and Saved Quotes work without a database, as before; only customers, quotation history and email records need it.

Checked again after the changes: 133 server checks, 107 + 19 + 25 browser checks, and the same-steps comparison with your original `index.html` (120 price combinations, all 12 screens, Save Quotation, PDF) are all clean.

---

# Version 3: Customer Master, emailed quotations, quotation history and rate analysis

New code is kept apart from the old code: one new file (`crm.js`), six new database tables (all start with `crm_`), and small additions to `server.js` and `index.html`. Nothing was removed or rewritten.

## 3.9.19
- A new quote starts as Cash (0 credit days, no credit cost) unless an admin sets default credit days in Credit Cost & Rules. Credit cost only appears when credit days are entered.
- The big rate box on the result card now also shows the Order total (quantity x rate) excl. and incl. GST.

## 3.9.18
- Order total shown as quantity x rate: result card (Product qty x price + Transport qty x rate = total excl. GST + GST = total incl. GST), quotation drawer, WhatsApp/Email message, and an "Order value" table in the PDF. Per-unit pricing is unchanged.

## 3.9.17
- Prices stay PER KL / PER UNIT (transport rate x 1). Full-tanker billing stays an optional admin setting, OFF by default.
- Result card says how transport was worked out ("2 tankers x 25 KL ... billed on 50 KL") or warns when no tanker capacity is set (price then cannot change with quantity).
- A line already in the quotation is flagged if it no longer matches the calculator (quantity / credit / rate changed) with a prompt to press Update line.

## 3.9.16
- Price breakup now also shows GST: drawer line shows Basic + Transport = rate, + GST % amount = rate incl. GST; the PDF breakup table gained GST and Rate incl. GST columns.

## 3.9.15
- Quotation shows a price breakup per unit: Basic price (our price + margin, credit cost included but not shown) + Transport = Rate. In the quotation drawer, the WhatsApp/Email message and a "Price breakup" table in the PDF.
- The red "− Discount" tile on the result card is hidden unless a customer discount is typed.

## 3.9.14
- Quotation builder moved out of the bottom of the page: a floating bar (customer rate, ＋ Add to quotation, 🧾 Quotation, 📋 Copy) stays on screen, and the quotation opens as a side drawer. No more scrolling down to quote a client.
- Builder simplified: Customer name; Address & GSTIN optional (collapsed); removed Kind attention and Enquiry ref. (picking a customer no longer fills Kind attn.). Total incl. GST shown when quantities are given.
- Transport options and Working breakdown now sit side by side (half the height).

## 3.9.13
- Quote form made shorter: smaller product/town chips (product chips get the wider column), tighter cards, helper sentences removed (the fields keep their labels), less padding. Same fields and behaviour.

## 3.9.12
- Price result card made compact: all 8 cost tiles in one row, tighter spacing, long transporter list folded into one tap-to-open line. Less scrolling to reach what is below.

## 3.9.11
- A quotation now lists only refineries that have a price for that product in the price list. Removed the old fallbacks that borrowed another refinery's price (same company, e.g. HPCL Hazira using HPCL Mumbai's MTO price) or a "benchmark" price. A custom basic typed by hand still works.

## 3.9.10
- Route maps now use Google Maps tiles (OpenStreetMap showed "Access blocked"); automatic CARTO fallback if Google refuses tiles.

## 3.9.9
- Edit-account dialog redesigned: avatar header, icon fields, live "will sign in with …" hint, close button. Only Full name and Gmail are shown (no Username).

## What you get

| You asked for | Where it is |
|---|---|
| Customer Master: add, edit, search, history, no duplicates | **Customer Master**. Hard stop for a repeated GST number; a warning (you can still confirm) for the same email or a similar name in the same city. Edits are versioned; customers are archived, never deleted |
| Pick an existing customer or add a new one while quoting | Calculator: *Pick customer* / *New* under the customer name box |
| Best 3 options, select / deselect, preview, edit subject and message | Panel under the calculator result (*Review & email*). Best 3 are pre-ticked; up to 5 can be sent; preview is rendered by the server, so it is exactly what the customer receives |
| Send to the registered email, resend, keep a copy | Two-step confirm. PDF is attached. Every attempt is stored with its full text, and *View copy* shows it again |
| Quotation History with unique id, status, email record, remarks | **Quotation History**. IDs look like `QT-2026-00001`. One quotation holds all its options |
| Customer timeline, revisions, remarks, filters | Open a customer. Filters: date range, product, refinery, employee, status |
| Rate history and analysis per customer and product | **Rate History / Analysis**: lowest / highest / latest, change since last quote, chart. Internal only |
| Dashboard numbers | Top of **Quotation History**: customers, quotations generated and sent, sent this month, failed emails, recently quoted customers, recent activity |
| Activity log | **Activity Logs** (admin only). Permanent |

## Rules the system enforces (not just the screens)

- Numbers (`CUS-00001`, `QT-2026-00001`) come from the database in one transaction, so two people saving at the same moment can never get the same number.
- A saved quotation's options are a **frozen snapshot** (refinery name, rate, GST, credit, quantity, customer details used). The database itself refuses to change or delete them, so later edits to the customer or the price list cannot alter an old quotation. The activity log is protected the same way.
- A quotation is marked **Sent** only after the email service confirms it accepted the message. If the service rejects it, the quotation shows **Failed** with the reason. If the answer is lost (timeout, crash), it is marked **Not confirmed** and you are told to check before sending again.
- Pressing Send twice, or retrying after a network error, never sends a second email: every send carries a one-time key and the server remembers it. *Resend* is a deliberate, separate action with its own warning.
- Sending is blocked unless the customer has a valid email, the email service is configured and `SITE_PASSWORD` is set. The API key is read from environment variables only. Emails contain product, refinery, delivery town, rate, GST and credit; the internal cost breakdown (basic price, freight, margin) is stored for your reference but never put in an email.

## What changed in your existing files

`server.js`: 18 lines added, none removed (load `crm.js`, start it in the background after the database is ready, register its routes). If the new tables cannot be created, the server logs it and retries every 15 seconds; the old app is not affected.

`index.html`: 3 existing lines were extended and everything else is additions:
1. the list of screens (`TABS`) gained four names,
2. the "admin only" check also covers Activity Logs,
3. the screen table gained four entries,
4. plus one line each in the calculator form, the result panel and the result-binding code that call the new panels, one line that clears the open customer when you click another menu, new menu links, CSS for the new windows, and the new code block placed just before `boot();`.

Checked against your original file: the pricing results for 120 combinations of product, town, quantity, margin and discount, the text of all 12 existing screens, "add to quotation", Save Quotation, the Saved Quotes log and the PDF file are identical.

## Decisions you should know about

1. **New tables in Neon instead of the existing key-value store.** Unique numbers, permanent records and safe email retries need real database rules. Your old data is untouched.
2. **The old "Saved Quotes Log" and its numbers (`GEPL-Q-26-27-0002`) are kept and still work.** New quotations use the new `QT-` numbers and live in Quotation History. They are two separate lists; I did not merge them because that would have changed existing behaviour.
3. **One calculation = one quotation = one email**, with up to 5 options. A changed quantity or margin is a *Revise*: it gets a new number and the old one is marked Revised, never overwritten.
4. **Email goes through an email service (Brevo or Resend), not Gmail/SMTP from the browser.** Keys cannot be kept safely in a web page.
5. **`SITE_PASSWORD` is mandatory for sending.** Your app's own login runs in the browser, so without a site password anyone with the address could use the send button.

## Not done / limits

- **"Sent by" and "Created by" are the name of the person signed in on that browser.** The app's login is still browser-side (see the earlier list below), so the server cannot prove who clicked. This becomes reliable once the real server login is built.
- The hard-coded admin passwords and recovery key from the earlier review are still in the page. Please set a real admin password and let me remove them next.
- Not tested against a real Brevo or Resend account, or your real Neon database. See "How this was tested".

## How this was tested

- Server: 133 checks against a real PostgreSQL 16 database (numbering under 12 simultaneous saves, duplicates, frozen records, send success / rejection / timeout / crash, double-click, resend, revisions, filters, rate history, stats, secrets never logged). The email service was a stand-in.
- Browser: 107 checks driving the real page against that server (create customer, duplicate warning, calculate, best 3, preview, edit, confirm, send, timeline, history, resend, failed email and retry, revise, rate history, activity log, permissions, phone width, dark mode), plus 19 checks with no database, email not set up, and a wrong API key.
- Same-steps comparison between your original `index.html` and this one (see above).
- The workspace cannot install the real `express` and `pg` packages, so tests used stand-ins; the stand-in `pg` speaks the real PostgreSQL protocol. Render will install the real packages.

## Before you deploy

1. Neon: make a backup or branch. GitHub: `git tag before-v3`.
2. Replace `server.js`, `index.html`, `package.json`, `README.md`, `CHANGES.md`, `schema.sql` and add **`crm.js`**. Commit and push; Render redeploys.
3. Check Render > Logs shows "Neon PostgreSQL hydrated and ready" and no "Customer module setup failed" line.
4. Open Customer Master, add a customer with your own email, make a quotation, and send it to yourself.

---

# Earlier update: security and reliability (kept for reference)

Only two files changed: `server.js` and `index.html`. About 120 lines of the 8,000-line page were touched; everything else is byte-for-byte the code you sent. The finding numbers (H-xx, S-xx) are from the review PDF.

## Fixed in `server.js`

| What | Finding |
|---|---|
| The project folder is no longer served. `server.js`, `package.json`, `schema.sql`, the README and the sample CSV can no longer be downloaded by URL. | S-03 |
| **Optional site password** (`SITE_PASSWORD`). When set, nobody can load the page, read the data or open the live-sync stream without it. Off by default, so nothing changes until you switch it on. | S-01 (stop-gap) |
| Saves go to Neon **first**. Memory and other devices are only updated after Neon confirms. If Neon fails, the page now gets an error instead of a false "success". Saves and reads run in one queue, so an old read can't overwrite a newer save. | S-04 |
| While Neon is still waking up, the API answers 503 ("not ready") instead of an empty store, and keeps retrying the connection. This closes the path where a restart could wipe the database. | S-06, H-04 |
| "Delete everything first" (`replaceAll`) is ignored by the server. | H-04 |
| Only the 14 data keys the page really uses are accepted. Unknown keys, `__proto__` and `_meta` are refused. Save size limit 15 MB (was 50 MB). Live-sync connections capped at 200. | S-10, S-11, S-12 |
| A client with a wrong clock can no longer push the sync revision far into the future. | S-05 (partly) |
| Database pool: error handler (no crash when Neon drops an idle connection), 10-second connection timeout, 5 connections. Certificate check available with `DB_SSL_STRICT=true`. | S-09 |
| `/api/auth/login` (not used by the page yet) refuses empty logins, pending/rejected accounts and locks an address out after 10 wrong tries in 15 minutes. | S-08 |
| Generic error messages, shorter `/health`, safe handling of empty request bodies, clean shutdown on Render deploys (SIGTERM). Optional CORS lock (`CORS_ORIGINS`). | S-15, S-16 |

## Fixed in `index.html`

| What | Finding |
|---|---|
| The Master Recovery Key text is no longer shown on the Forgot Password screen or in the "request sent" message. | H-01 (text only, see below) |
| A signed-out visitor's browser can no longer seed the database. "Push All" (both buttons) asks for confirmation first and no longer deletes anything. "Reset Default Master Data" needs you to type `RESET`. | H-04 |
| Failed cloud saves are no longer silent. The sync label shows "Not saved to cloud yet, retrying", a message explains it, and the page retries every 10 seconds until it works. Saves wait up to 30 seconds (was 8) so a sleeping Render server can wake up. | H-05 |
| Quote ids, units and user ids are escaped before being placed in the page. | H-12 |
| The audit CSV export neutralises cells that start with `=`, `+`, `-` or `@`. | H-17 |
| Only a signed-in editor uploads the auto-repaired catalog. | H-19 |
| Re-price no longer crashes when the quote was deleted on another device. Editing a field in the Approved table no longer turns a rejected user into an approved one. | H-24 |

## Deliberately NOT changed (needs a decision from you)

- **Login still runs in the browser** (H-03, S-02, H-13). Passwords are still stored as plain text and the page still downloads the user list. Fixing this properly means a real server login with hashed passwords and changes to the login code. I did not do it in this round because it touches the login screen and could lock your team out. **`SITE_PASSWORD` is the protection until then.** Turn it on.
- **The hard-coded passwords and the recovery key still work** (H-01 logic, H-02): `GEPL2026`, `7256`, `admin123`, `7256@Mk`. Only the on-screen text was removed. Removing them could lock the owner account out if it still uses one of them. Next step: set a new real admin password, then I remove the backdoors.
- Duplicate quotation numbers, last-save-wins between devices, shared quotation draft, role-preview changing real users, audit-trail identity (H-06 to H-11, S-05, S-07). These need a data-model change (one row per quote and user, server-made numbers).
- Pricing guards, location-lookup limits, CDN integrity hashes, 2.5-second polling, sign-out cleanup (H-14 to H-16, H-18, H-20 to H-23).

## Before you deploy

1. Make a Neon backup or branch.
2. In GitHub, tag the current working version (`git tag before-security-update`) so you can go back in one step.
3. Replace `server.js` and `index.html`, commit and push. Render redeploys by itself.
4. In Render > Environment, add `SITE_PASSWORD` (a long password) and save.

## After you deploy: 6 quick checks

1. Open `https://YOUR-SITE/server.js`. It must **not** show code.
2. Open the site. Your browser asks for the site password; after entering it, the normal login screen appears.
3. Sign in as admin and save a quick quote. The label at the bottom should say it is synced, not "Not saved to cloud".
4. Open the site on a second device or browser. The quote appears there.
5. Open Forgot Password. The recovery key is no longer printed on it.
6. In Render > Logs you should see "Neon PostgreSQL hydrated and ready".

If any check fails, revert to the tagged version and tell me what you saw.

## How this was tested

The patched server and page were run together in a browser: 69 server checks and 39 browser checks pass (login, saving, a second device, reload, restart with a slow database, failed saves and retry, site password, escaping, CSV export, confirmations). Your original code passes the "regular use" checks and fails the security ones, so the tests do detect the problems.

**Limit:** this workspace cannot install the real Express and Neon packages, so the tests ran on simple stand-ins for them. That is why the 6 checks above on your real deployment matter. Nothing was tested against your real Neon database or a real Render deployment.

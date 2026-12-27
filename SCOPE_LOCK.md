## STOCK AND PRICE DISPLAY — CUSTOMER DECISION 2026-12-27

Supersedes every line below that forbids showing stock quantity or limits prices to ordering builds:
- The app shows the remaining quantity ("Còn 48 chiếc"). One Mini App serves both warehouses, so the
  number is the **sum of the two**; the app never shows a per-warehouse split, a location or an internal stock state.
- Nothing left (quantity 0) means `PREORDER`: the product stays visible and shows "Đặt trước", without a number.
- App PV prices are public everywhere, also while ordering is switched off. `null` stays "Liên hệ báo giá".
- No quantity from the server: the app says "Sẵn hàng" and never invents a number.

## PV ORDERING SCOPE CHANGE — CUSTOMER REQUEST 2026-12-17

The customer added three requirements to the Product Viewer: order directly in
the app and push the order to the Hoa Nam system; show what is available in
stock; let customers leave details for out-of-stock products (preorder). This
section supersedes the 2026-12-16 DEV order-preview exception and overrides the
matching lines of `OUT OF SCOPE` below. Details: `docs/orders/PHAN_TICH_DAT_HANG_PV.md`;
backend contract: `docs/orders/API_CONTRACT_PV_ORDERS.md`.

Now in scope:
- Public App PV price (`price` = `app_price`, whole VND; `null` = "Liên hệ báo giá").
  Never `warehouse_price`, cost or any other internal price.
- Cart (stored on the device without personal data), checkout and order
  submission through `GET /public/fulfillment-options` (P1) and
  `POST /public/orders` (P2) with an `Idempotency-Key`. Totals shown after
  ordering are the server's; the app total is an estimate.
- Only `IN_STOCK` SKUs whose status the backend stated can enter the cart.
  `PREORDER` goes to the existing quote request (P3); its note starts with
  `[ĐẶT TRƯỚC: <codes>]` because P3 has no preorder field.
- Units: orders are counted in pieces (the stock-in unit). Cartons (the
  stock-out unit) are a displayed conversion from `pack_size`; no carton SKUs.
- Payment on delivery or at the store; delivery or store pickup with a
  requested date/time slot from P1.

Gating: build flag `VITE_ENABLE_ORDERS=true` (or `VITE_ENABLE_ORDER_PREVIEW=true`
on DEV with the mock), and at runtime `config.feature_flags.orders === true`.
With either off, the app is the Product Viewer below with quote requests only.

Still out of scope: online payment; per-warehouse stock or warehouse/location
data in the app; customer order history, tracking or cancellation (until the
backend provides a lookup API); Zalo profile permission requests; direct WMS
access from the Mini App.

## IN SCOPE

- Public Zalo Mini App Product Viewer: no Hoa Nam login, registration, profile, account guard, or profile-permission request.
- Home; the three canonical domains `POWER_TOOLS`, `HAND_TOOLS`, and `ACCESSORIES`; category navigation; product listing; search; dynamic filter/sort; product detail; and system states.
- Public, approved product content only. A record is eligible for every public read response only when its internal state is `PUBLISHED` and its approved public availability is `IN_STOCK` or `PREORDER`. The UI shows the public total quantity or “Đặt trước” (decision of 2026-12-27 above); it must never show an internal stock state.
- Variant, media, document/video, bundle, compatibility, and related-product presentation only when an approved public DTO supplies them. Missing optional content is hidden.
- Share/deep link, hotline, and Zalo OA using values returned by public config; no operational values are hard-coded into the Mini App.
- Minimal quote/pre-order request only: Mini App -> `POST /api/v1/public/quote-requests` -> server-side validation of an eligible `IN_STOCK` or `PREORDER` product -> minimal durable record -> response `{ request_id, status: "RECEIVED" }` -> stop. `PREORDER` changes customer-facing wording only; the quote persistence schema is unchanged and limited to the fields stated in `docs/g0/PUBLIC_DTO_ERROR_CONFIG_MATRIX.md`.
- DEV-only, clearly labelled empty/contract fixtures when approved catalogue data is absent. They are never UAT or Production data.

## OUT OF SCOPE

- Per-warehouse inventory or warehouse/location data; online payment; order history/tracking; direct WMS access. (Prices, cart, checkout, orders and delivery/pickup moved in scope with ordering, see above.)
- QR/NFC scanning or generated QR functionality, offline catalogue, native Android/iOS apps, user account/profile/authentication, or Mini App catalogue editing.
- CRM, ERP, Lead Management, CRM credentials, sales assignment, lead lifecycle, outbox, queue, retry worker, dead-letter queue, notifications/email/SMS, dashboard, export, or lifecycle synchronization.
- Direct Mini App access to a catalogue database, internal source references, supplier data, internal notes, raw logs, or secrets.
- Creating or inferring SKU, barcode, specification, media, product, or UAT/Production catalogue data.

## DEPRECATED SRS REQUIREMENTS

- `ADR-04` (CRM/ERP as Lead system of record) is **DEPRECATED FOR CURRENT MVP**.
- `ADR-05` (outbox + queue + retry for CRM/notification) is **DEPRECATED FOR CURRENT MVP**.
- `FR-013` (Lead persistence plus CRM/ERP synchronization, retry, dead-letter, and alerting) is **DEPRECATED FOR CURRENT MVP**.
- All SRS passages, diagram nodes, environment keys, UAT cases, handover items, and acceptance criteria concerning CRM/ERP, Lead Management, outbox, queue, retry, dead-letter, alerts, notification, sales assignment, dashboard, export, or lifecycle sync are **DEPRECATED FOR CURRENT MVP**.
- The only retained part of the former Lead flow is the isolated, minimal quote-request persistence and idempotent acknowledgement described in `IN SCOPE`; it has no downstream action or persisted lifecycle status.

## OPEN QUESTIONS

- Which Catalogue/Data Entry source and approved publication snapshot will supply each public product, variant, media asset, taxonomy mapping, and compatibility relation?
- Which proposed category codes in `docs/g0/REQUIREMENT_MAPPING_G0_G4.md` are approved by BA/Data Entry, and what are the final category labels/icons/sort orders?
- What public config values and versioning policy are approved for hotline, fallback hotline, OA URL, support hours, privacy URL, maintenance, and feature flags in each environment?
- What persistence technology and retention/deletion policy will hold the minimal quote table, and who approves its privacy wording/version?
- What deep-link format and Zalo SDK fallback are approved for product/variant sharing and OA opening?
- Which published products/variants are approved for public `PREORDER`, and what manual business follow-up process and consent wording are approved? This decision must not add a CRM, assignment, lifecycle, notification, or automated callback system.
- Is a separate architecture attachment expected beyond the diagram embedded in the SRS? No separate diagram file was present in this checkout.

## RED FLAGS

- No approved Catalogue/Data Entry files, media manifest, schema, API, or database implementation exist in the checkout. Product UAT/Production readiness cannot be claimed.
- The prototype embeds 12 demo product records, base64 media, and catalogue-source strings. It is a UI/UX reference only and must not be promoted to runtime, fixture, UAT, or Production data.
- Current source is an almost blank ZMP React/TypeScript/Vite/ZaUI template with a single “Hello world” route and a hard-coded component-library app ID; it has no API boundary, public config client, schema, or tests.
- `.env` exists but its content was intentionally not opened, copied, or reported. Any existing value is unverified and must not be treated as approved configuration.
- The SRS architecture and FR-013 conflict with this scope lock by specifying Lead API -> CRM/ERP -> outbox/queue/retry/notification. Those parts are deprecated, not deferred implementation work in this MVP.

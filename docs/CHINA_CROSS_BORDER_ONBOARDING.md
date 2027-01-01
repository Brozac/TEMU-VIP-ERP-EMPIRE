# China Cross-border Seller Onboarding

This runbook applies to the project's two logical shops:

- **Store B — VIP**: primary shop, 3.0x pricing multiplier.
- **Store A — Radar**: secondary shop, configured separately from B.

The shop labels are ERP labels, not Temu seller categories. The onboarding plan supplied by the business owner is one Chinese legal entity with separate Temu shop IDs, Fully-managed fulfillment, JIT enabled by Temu, an initial seller-console CSV upload, then API integration. Temu must show each approval in the seller account before live publishing or order processing is enabled.

## 1. Seller entity and shops

1. Register the Cross-border seller account using the actual legal entity and its authentic business, identity, settlement, and tax information.
2. Select the Fully-managed (全托管) seller model for this operation.
3. Use the seller console's approved multiple-shop process to create Store B and Store A under the same entity. Keep the two shop IDs (`Mall ID`), approval state, and separate per-shop deposits recorded independently. The operating policy provided for this project is the same license/bank settlement details for a second shop, subject to the first shop remaining in good standing.
4. The operating policy provided for this project allows up to three Fully-managed and three Semi-managed shops per entity. This ERP currently manages only the two logical shops A and B; do not exceed the account's displayed eligibility or Temu's current approval limits.
5. Budget RMB 1,000–2,000 as the expected individual shop deposit, then pay only the amount shown in the seller console. Complete any category, buyer/whitelist, and JIT pre-sale approval steps shown for each shop.

The Fully-managed flow uses a Temu-designated consolidation warehouse in China; it does not require the seller to stock a US/EU warehouse. The operating plan expects Temu to handle international shipping, customs, last-mile delivery, and customer service, while the seller pays domestic freight to the designated intake point. Budget RMB 8–15 per parcel only as an estimate; use the actual carrier quote and shop instructions.

## 2. Temu JIT and fulfillment

Temu-side JIT/pre-sale approval and the ERP's JIT purchase-order generator are separate:

- Temu-side JIT must be activated for the seller/shop through Temu's seller console or buyer approval workflow.
- The ERP may create an internal purchase order after an order's exact payment status matches the per-shop allowlist configured in `TEMU_JIT_ELIGIBLE_ORDER_STATUSES_A` or `_B`.
- The ERP does not purchase from 1688, pay a supplier, inspect goods, print Temu labels, book domestic delivery, or confirm warehouse receipt.
- The seller remains responsible for the delivery SLA shown in the shop's current JIT policy. The working operating target provided for this project is 24 hours to dispatch/submit tracking and 48–72 hours for delivery and warehouse intake. Check the live shop SLA and penalty table before relying on those targets.
- The operating plan's additional JIT deposit estimate is RMB 5,000. The actual amount must be taken from Temu's shop console before payment; do not treat this estimate as a universal fee.
- The policy figures supplied for planning are a 1x goods-value penalty for missing the 24-hour dispatch/tracking target and up to 5x for delays beyond 48 hours or cancellation for lack of stock. Reserve against that exposure, and use the exact penalty schedule currently displayed for each shop.

Do not treat an order as paid based only on its existence in an order list. First inspect the authorized API response for this seller, identify the exact payment-status field/value that denotes confirmed payment, then set the exact value(s), comma-separated, in `TEMU_JIT_ELIGIBLE_ORDER_STATUSES_A` or `_B`. An empty value intentionally creates no JIT POs.

## 3. Initial catalog upload

1. Populate the ERP products for the intended shop and review SKU, title, category, images, variants, price, sourcing URL, and product compliance.
2. The initial operating target is 86 products. Some categories/accounts may require initial listings or activity (the working range supplied is 50–100 products/sales) before self-developed API approval; request API enablement from the assigned buyer if the developer console does not offer it.
3. The Products page exports a catalog CSV from the current database for review. The pipeline can also generate `data/TEMU_BATCH_B_READY.csv` or the matching A file at runtime, but neither file is prepopulated in this repository. These ERP exports are not Temu's proprietary upload template. Download the current official batch template from the seller console and map columns explicitly before upload.
4. A zero-on-hand ERP product is exported with stock `0` unless the shop is Fully-managed and its `TEMU_JIT_LISTING_ENABLED_A` or `_B` flag is `true`; after explicit activation, that shop's configured JIT listing quantity (default 99) is used for zero-on-hand items. This does not alter physical stock in the ERP.
5. Upload a small test batch first, resolve Temu's category/attribute/image/compliance errors, then upload the remaining approved catalog. No product upload can be guaranteed to complete in one minute.

## 4. Open Platform credentials and API

1. Create or request a Self-developed App in the Open Platform available to this Cross-border seller account.
2. Request only the approved scopes required by the integration:
   - `temu.local.goods.v2.add` — product creation.
   - `bg.local.goods.stock.edit` — inventory update.
   - `bg.order.list.v2.get` and `bg.order.detail.v2.get` — order retrieval.
3. Use the gateway documented for this account: `https://openapi-b-global.temu.com/openapi/router`.
4. The current ERP configuration uses one shared App Key and App Secret, with an independent Mall ID and Access Token for each shop. If Temu issues separate apps/secrets, stop; the current integration does not support separate app credentials per shop.
5. Store secrets only in the server `.env`, never in Git, CSV files, chat, or screenshots. Set these values:

   ```env
   TEMU_BASE_URL=https://openapi-b-global.temu.com/openapi/router
   TEMU_APP_KEY=
   TEMU_APP_SECRET=
   TEMU_MALL_ID_B=
   TEMU_ACCESS_TOKEN_B=
   TEMU_MALL_ID_A=
   TEMU_ACCESS_TOKEN_A=
   TEMU_FULFILLMENT_MODEL=FULLY_MANAGED
   TEMU_JIT_LISTING_ENABLED_A=false
   TEMU_JIT_LISTING_ENABLED_B=false
   TEMU_JIT_LISTING_STOCK_A=99
   TEMU_JIT_LISTING_STOCK_B=99
   TEMU_JIT_ELIGIBLE_ORDER_STATUSES_A=
   TEMU_JIT_ELIGIBLE_ORDER_STATUSES_B=
   ```

6. Ask Temu which token covers order details/address data and record its expiry or renewal date. The working expectation for this project is a 90-day product/inventory token and a shorter 7–30-day renewal window for sensitive order details; the app does not perform OAuth refresh. Track dates in the operator's secure credential manager.

## 5. Safe activation sequence

1. Configure and test Store B first. Keep `AUTO_PILOT_ENABLED=false`, `TEMU_JIT_LISTING_ENABLED_B=false`, and live purge disabled.
2. Verify an order-list read and order-detail read against Store B. Confirm the response belongs to the correct Mall ID and determine the exact paid-status value.
3. Set the exact paid status allowlist, then verify the ERP creates only internal draft POs for eligible, non-cancelled orders.
4. After Temu confirms seller-side JIT activation for B, set `TEMU_JIT_LISTING_ENABLED_B=true`. Publish one reviewed product and verify it in the seller console.
5. Repeat the same isolated checks for Store A with its own Mall ID and token. Never substitute one shop's token for the other.
6. Enable scheduled Autopilot only after both store tests, pricing, catalog, stock target, and fulfillment SLA are reviewed. Keep destructive cleanup disabled until its dry-run output is checked.

Temu may change shop eligibility, category restrictions, fees, API scopes, token policies, templates, and delivery penalties. Recheck the account's live seller-console terms before each production change.

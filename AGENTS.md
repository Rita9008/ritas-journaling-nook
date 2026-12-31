# Rita's Journaling Nook — product and storefront invariants

These are Rita's approved requirements. Apply them to **all existing and future products** and any new product-import file, storefront theme, admin view, or order-summary implementation. Do not patch individual product IDs to fix general layout or business logic.

## Catalog and inventory
- Level 1: product/series name, manually imported by Rita. Customer title is short, distinct English, based on brand or style; no internal SKU or filenames in the public UI.
- Level 2: independent style/color/material combinations (e.g. A washi, A PET, B washi, B PET). Retain useful verified width, dimensions, material, foil, texture, craft keywords and correct variant photo. Never invent uncertain facts.
- Level 3: portion and whole-package options (plus explicitly added custom portions), each with exact specification and independent SKU, price, and inventory. Use structured text and numeric fields, never require Rita to maintain delimiters by hand.
- English customer-facing portion labels are derived from the specification: length-based tape portions **Loop**, counted portions **Small Pack**; whole packages **Full Roll**, **Full Book**, **Full Box**, **Full Pack** (a complete set may be **Full Set**). Chinese labels remain 分装 / 整卷 / 整本 / 整盒 / 整包. Do not store English display labels back into operational SKU type columns; use the shared `RitaCustomerPresentation.packEnglish` in customer-facing screens, including new screens.
- Preserve explicit human edits, including manually entered price overrides, specifications and stock. Imported/researched suggestions never overwrite reviewed values; flag actual changes for review. Save once and keep the approved choice; unrelated stock/listing changes must not recreate defaults or alter other products.
- MAIN defines current product structure. SKU is the authoritative per-option stock/price record. Synchronize changes only to the intended product; no duplicate legacy default variants. Do not expose unconfirmed prices/options as purchasable. Use current sheet pricing settings and preserve price overrides.
- Whole-to-portion stock conversions use floor(whole quantity / portion quantity) per whole package; track remainder. Example: 500 cm / 160 cm -> 3 loops, 20 cm remainder. Derive missing weight proportionally from one entered whole or portion weight; add 250 g packaging once to a shipment estimate.

## Customer-facing visual rules (all themes)
- Default English; small language switch. No internal SKU, audit notes, or stock-sync diagnostics on customer cards/details/orders.
- Product gallery: display the entire original image in a fixed-size container, scaled proportionately and centered using object-fit: contain. Show blank margins if necessary; never clip the main image or stretch it. Only a style thumbnail may crop a known region to represent a style. Thumbnails and style buttons have stable sizes. Switching photos/styles must not shift the layout.
- Show actual variant photos where verified, not text-only or guessed photos. Put concise dimensions/material/finish keywords under the detail heading.
- Level-3 options are compact, equal-sized horizontal buttons, wrapping only as needed. Display portion/package label and smaller exact specification, not separate prices. The only selected total appears at the bottom right, with Add to bag below. Customer preview recalculates total on option/quantity change.
- New products and themes use the shared customer scripts and styles, not per-product markup or copied logic. Keep the customer preview structurally consistent with the public storefront. Customer checkout remains subject to the owner's explicit launch decision.

## Quality gate
Before declaring a change ready, test at least one long portrait and one wide image, single- and multi-style products, length and counted portions, whole and custom units, a product with unavailable stock, desktop and mobile, and that unrelated reviewed SKU values remain unchanged. Compare current live website with authoritative MAIN/SKU records; do not treat a deployed commit alone as proof that the live display works. For the first ~30 products, use problems to strengthen shared rules and regression checks before scaling to hundreds. Never require repeated manual review for a change Rita already confirmed.

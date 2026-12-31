# Owner SKU synchronization integration

`catalog-sync.js` is a pure module. It does not contact Google, mutate a sheet, expose data publicly, or implement authentication. Integrate it only in the existing authenticated owner catalog API. Keep current inventory/custom-split and sorting implementations intact.

## Raw snapshot

Call the authenticated Sheets adapter with `GET /v4/spreadsheets/{id}`, two ranges (MAIN A:AA and **entire SKU grid including any extra columns beyond Y**), `includeGridData=true`, and a fields mask such as:
```
sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),
data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,userEnteredFormat,dataValidation,note))))
```
Use separate range query parameters. The raw snapshot must include all rows, not merely the 112 products, to detect trailing formulas, notes, or auxiliary data. MAIN may have formula-only rows beyond the last real product; those are preserved. The SKU parser verifies headers including Y custom_split_source_id, MAIN AA pending_price_json, ID uniqueness and the exact template formulas E/M/T/U. It rejects unavailable template formulas instead of inventing formulas or using a nonstandard custom-split SKU.

## Preview and apply

```js
import {
  parseSyncSnapshot,planCatalogSync,syncPlanDescriptor,
  buildSyncBatch,verifyCatalogSync
} from "./catalog-sync.js";

// GET or authenticated read-only PREVIEW; server does not trust client plans.
const initial = parseSyncSnapshot(await readRaw());
const plan = planCatalogSync(initial, parentId, { resolveSpecChanges: [] });
const descriptor = syncPlanDescriptor(plan);
const guardDigest = await sha256(plan.fingerprint + JSON.stringify(descriptor));
// Return descriptor + digest (never return raw snapshot/fingerprint).
// UI displays warnings/conflicts, rows to update, new Draft rows, all retained historical and custom rows.
// For a spec difference, user may explicitly choose exact old SKU ID/fromSpec/toSpec:
// resolveSpecChanges: [{skuId:"...", fromSpec:"90枚", toSpec:"90页"}]
// Re-preview with these exact resolutions before requesting confirmation.

// POST/APPLY, same origin + owner auth + explicit preview confirmation:
// read again, re-plan server-side. Compare digest from PREVIEW.
const latest = parseSyncSnapshot(await readRaw());
const freshPlan = planCatalogSync(latest, parentId, { resolveSpecChanges });
if (await sha256(freshPlan.fingerprint + JSON.stringify(syncPlanDescriptor(freshPlan))) !== guardDigest)
  return conflict409("表格已变化，请重新预检");
// Generate IDs on approved APPLY only, not preview. ID factory must return >12 alphanumeric chars.
const batch = buildSyncBatch(latest, freshPlan, () => crypto.randomUUID());
if (!batch.requests.length) return {ok:true, noOp:true, ...freshPlan.summary};
// Google's spreadsheet-level batchUpdate (NOT values:batchUpdate) is atomic as a request.
await sheets(env, ":batchUpdate", {method:"POST", body:JSON.stringify({requests:batch.requests})});
const verified = parseSyncSnapshot(await readRaw());
const result = verifyCatalogSync(latest, verified, freshPlan, batch);
if (!result.ok) return conflict409("同步已发出，但回读未确认；不要自动重试");
return {ok:true, createdIds:batch.created.map(r=>r.id), summary:freshPlan.summary};
```

Use the service's existing owner-auth, request origin validation, and explicit confirmation. Compute SHA-256 on the server; digest alone is not authorization. Never use requests or proposed IDs supplied by the client. There is no Google Sheets version compare-and-swap, so re-reading immediately before batch write minimizes but cannot eliminate external edits between reads and the API request. On any verification mismatch, report uncertainty and do not automatically retry. A timeout after write must be treated as unknown, refresh and re-preview before any action.

After successful verification, invoke the inventory branch's existing whole-row sorter (which recognizes custom_split_source_id) with a fresh read; re-read/verify sorted IDs. Sorting is deliberately not included in this module because the other branch owns its implementation. Keep ordering failure distinct from SKU creation result; never repeat creation solely for a sorting issue.

## Behavior

- Exact/unique current style+package keeps its immutable ID. A normalized punctuation-only difference does not overwrite text. A safe sole old default -> sole new named style rename updates only SKU style. Nonempty differing old specs are kept unless explicitly resolved by SKU ID and exact old/new specs. Explicit resolution changes only spec text; original price, stock and quantity are preserved and the owner is warned to verify units. Multiple candidates, default-to-multiple or unknown packaging are reported, not guessed.
- Nonmatched historical SKU rows are never retired, hidden, deleted, or changed. Every row with Y custom_split_source_id is excluded from standard matching/creation/retirement.
- New options with clear package and spec get new unique IDs and Draft status; stock G remains blank (not inventoried), never activated. Strict unambiguous quantity parsing can populate N/O/P/Q only as appropriate (N remains blank unless confirmed pending purchase input); missing or mismatched unit leaves quantities blank. Existing F/N/O/P/Q are never overwritten by sync even if pending changed; apply only empty fields or same values, retain conflicting pending entries. New SKU carries confirmed exact-option pending price including an explicitly saved override. MAIN AA removes only successfully incorporated entries in the same batch. Remaining conflicts are visible and preserved.
- Uses full-row format/validation copy and individual formula copy for E/M/T/U from an exact formula template, writes only allowed new-row fields (not copied IDs, legacy references, notes, or split source). New note is a fresh audit note. No rewrite of existing calculations, prices, stock, IDs or status. Verify all preexisting values, notes, formatting and validation and all created ID/field/formula/format/validation after write.
- MAIN T is derived status only; written with successful change batch. No-op repeated plan has zero requests.
- Unknown template or malformed MAIN/pending record fails safely. Old SKU rows whose ID is missing are not overwritten; new rows append after last used cells including auxiliary columns. If such gaps prevent subsequent sort, report from the sorter rather than guessing.

## Fixtures

`node --experimental-default-type=module tests/catalog-sync.test.mjs`

The fixture runner mocks Sheets updateCells/copyPaste/appendDimension and verifies output through the same raw parser. It covers 001 sole rename, nonempty differing spec protection, explicit spec resolution, 008 shared whole set plus custom and historical rows, Draft creation, exact pending application and conflicting F/N preservation, formula/format/validation/old data checks, repeat-run idempotence, concurrent price mutation fail, and incorrect formula template rejection. No production writes.

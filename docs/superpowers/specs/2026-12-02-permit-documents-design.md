# Permit Documents table (L&I topic)

## Intent
L&I asked for atlas to show certificates of occupancy, denials, and variances alongside zoning documents. The L&I topic's "Zoning Permit Documents" table becomes **"Permit Documents"**: same place, two added columns, more document kinds. Data comes from two databridge tables L&I and CityGeo now maintain: `permit_documents` (eCLIPSE, Dan Whaland) and `permit_docs` (Alex's combined legacy table).

**Goals:** one table, newest first, listing every document for the address with type, status, and a link to the PDF.
**Non-goals:** li.phila.gov Property History (not in this change); the lawful-occupancy permits (L&I excluded them); DEPTLI-PERMIT_BKS / DEPTLI-VARIANCES (not delivered).
**Anti-goals:** losing any document the current table shows.

## Approaches
1. **Add to what's there:** keep `ais_zoning_documents` + `li_zoning_docs`, add `permit_documents` + `permit_docs` (legacy certificates only). Least change, but four tables, two of them old, and ZP rows have no status.
2. **Move onto the new tables (chosen):** `permit_docs` replaces `ais_zoning_documents`; `li_zoning_docs` is kept only to get the address's ZP permit numbers, because `permit_docs`' eCLIPSE zoning rows carry no address key and AIS `zoning_document_ids` doesn't list ZP numbers. Every displayed row comes from `permit_documents` or `permit_docs`.

Andy chose 2: it matches the mockup (ZP rows show status) and puts atlas on the maintained tables. In parallel, Alex will be asked to add `address_objectid` to `permit_docs`; when he does, the `li_zoning_docs` step is dropped.

## Lookups (all keys come from the AIS feature)
| Rows | Table | Where |
|---|---|---|
| eCLIPSE CO / Denial / Variance | `permit_documents` | `addressobjectid IN (eclipse_location_id split on \|)` |
| ZP numbers (keys only) | `li_zoning_docs` | `address_objectid IN (eclipse_location_id …)` (as today) |
| Zoning archive + legacy CO + CUO + ZP docs | `permit_docs` | `doc_id IN (zoning_document_ids)` OR (`doc_type = 'Certificate of Occupancy'` AND `permit_number IN (legacy_certificate_of_occupancy_permit_nums)`) OR (`doc_type = 'Certificate of Use and Occupancy'` AND `permit_number IN (legacy_certificate_of_use_and_occupancy_permit_nums)`) OR (`doc_type = 'Zoning Permit Document'` AND `permit_number IN (ZP numbers)`) |

Never match legacy certificates on `doc_id`: the CO and CUO series reuse the same numbers. Skip any OR branch whose key list is empty; skip the request when all are empty. The legacy permit-number fields are pipe-delimited strings and may be `""`.

The `permit_docs` request waits for the `li_zoning_docs` request (it needs the ZP numbers). `permit_documents` runs in parallel.

All verified against live data 2026-12-02 (sample addresses incl. 911 ARCH ST, 600 E LUZERNE ST, 337 N FRONT ST, 2013 N CROSKEY ST # A).

## Columns
| Column | eCLIPSE (`permit_documents`) | `permit_docs` |
|---|---|---|
| Date | `documentdate` | `date` |
| Permit Number | `permitnumber` | `permit_number` (`N/A` when empty or `"N/A"`) |
| Document Type | `documenttype`, with `Variance` → **Variance Granted**, `Denial` → **Permit Denial** (Andy) | `doc_type` |
| Permit Status | `permitstatus` | `permit_status`, title-cased (legacy is upper case); `N/A` when empty |
| # Pages | `N/A` (no column) | `num_pages`, `N/A` when empty |
| ID | `permitnumber`, linked to `documentlink` | `doc_id`, linked to `doc_url` |

Permit Number links to `https://li.phila.gov/Property-History/search/Permit-Detail?address=…&Id=…` (same as the Permits table) for eCLIPSE-style numbers (`XX-YYYY-NNNNNN`); legacy numeric permit numbers are plain text. *(Claude's call: unknown whether Permit-Detail handles legacy numbers.)*

Rows sorted newest first, as today. Table title "Permit Documents (n)"; existing loading spinner and pagination kept.

## Constraints
- `permit_docs` is served by Carto V3 only (slower; Carto V3 caches `sql=` by query text — `table=` avoids that). `permit_documents` is PostgREST.
- Neither new table exists on direct Carto (`phl.carto.com`), so `fetchTableWithFallback`'s fallback fails for them; those rows then don't show. Accepted, no AGO fallback added. *(Claude's call)*
- Gateway rejects URLs over ~2,100 chars. Addresses with very many documents could build a long `where`; the current `ais_zoning_documents` IN-list has the same exposure. Not handled now. *(Claude's call)*
- Unit documents appear only at the unit address (same as today).

## Left to the builder
Store state and function names (match LiStore's existing `fillLi…` / `loadingLi…` pattern), `apiSources.js` keys, and the shared row-shaping helper replacing `addDataToZoningDocs`.

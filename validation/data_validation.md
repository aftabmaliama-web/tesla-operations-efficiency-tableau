# Tesla Tableau Data Validation

Validation run: 2026-07-26  
Dataset window: Q1 2025 through Q2 2026  
Authoritative inputs: all eight CSV files in `data/`

## Result

**Overall status: PASS**

- 47 checks passed
- 0 warnings
- 0 failed checks
- All eight authoritative source CSVs match the approved SHA-256 integrity lock

Re-run validation from the repository root with:

```powershell
node .\validation\validate_data.mjs
```

The machine-readable result is in `validation/validation_results.json`.

## Files and grains inspected

| File | Rows | Expected grain | Status |
|---|---:|---|---|
| `dim_period.csv` | 6 | One row per quarter | PASS |
| `dim_model_group.csv` | 2 | One row per model group | PASS |
| `dim_geography.csv` | 3 | One row per geography | PASS |
| `fact_quarterly_company.csv` | 6 | One row per quarter | PASS |
| `fact_vehicle_operations.csv` | 12 | One row per quarter x model group | PASS |
| `fact_geographic_revenue.csv` | 18 | One row per quarter x geography | PASS |
| `source_registry.csv` | 12 | One row per source ID | PASS |
| `data_dictionary.csv` | 23 | One row per authoritative documented table-column pair | PASS |
| `docs/data_dictionary_addendum.json` | 5 | One row per added provenance/derivation field definition | PASS |

Every quarter contains one company row, both supplied model groups, and all three supplied geographies.

## Checks performed

| Check area | Tests | Status |
|---|---|---|
| CSV structure | Expected headers, consistent row widths, parseable CSV | PASS |
| Primary/composite keys | Duplicate `quarter_id`, `model_group_id`, `geography_id`, source ID, and table-column pairs | PASS |
| Required values | Missing keys, source IDs, required measures, and required descriptive fields | PASS |
| Foreign keys | Orphan quarter, model-group, and geography IDs | PASS |
| Source lineage | Fact source IDs exist in `source_registry.csv` and map to the intended dataset | PASS |
| Source integrity | All eight authoritative CSV byte hashes match `source_csv_hashes.lock.json` | PASS |
| Types | Configured numeric fields parse as finite values; derived flags are valid booleans | PASS |
| Percentage validity | Lease share is 0%-100%; reported margins remain within plausible percentage bounds | PASS |
| Economic signs | No negative vehicle volumes, revenue, capex spend, cash balance, or energy deployment | PASS |
| Derived metadata | Each derived geography row has a derivation note | PASS |
| Period dimension | Quarter IDs, sort keys, and sequential quarterly coverage | PASS |
| Financial reconciliation | Revenue components, margins, free cash flow, and energy deployments | PASS |
| Data dictionary coverage | All fact fields documented across the authoritative dictionary plus five-row addendum | PASS |

Negative operating income, operating cash flow, or free cash flow is allowed because those values can be economically valid. Q2 2026 free cash flow is therefore not treated as an impossible negative.

## Vehicle total reconciliation

Model-group rows sum exactly to the total row in each Tesla quarterly production and delivery release.

| Quarter | Production sum | Disclosed total | Delta | Delivery sum | Disclosed total | Delta |
|---|---:|---:|---:|---:|---:|---:|
| 2025Q1 | 362,615 | 362,615 | 0 | 336,681 | 336,681 | 0 |
| 2025Q2 | 410,244 | 410,244 | 0 | 384,122 | 384,122 | 0 |
| 2025Q3 | 447,450 | 447,450 | 0 | 497,099 | 497,099 | 0 |
| 2025Q4 | 434,358 | 434,358 | 0 | 418,227 | 418,227 | 0 |
| 2026Q1 | 408,386 | 408,386 | 0 | 358,023 | 358,023 | 0 |
| 2026Q2 | 451,758 | 451,758 | 0 | 480,126 | 480,126 | 0 |

The six release URLs are retained in `source_registry.csv` and in the machine-readable reconciliation output.

## Revenue and cash-flow reconciliation

- Geographic revenue equals total company revenue in every quarter; all six deltas are **$0 million**.
- Automotive revenue + energy revenue + services and other revenue equals total revenue in every quarter; all six deltas are **$0 million**.
- Free cash flow equals operating cash flow less capex in every quarter; all six deltas are **$0 million**.
- Gross and operating margins recalculate within **0.05 percentage points**, allowing for disclosed one-decimal rounding.
- Energy storage deployments equal the figures in the corresponding Tesla operations releases.

Explicit Q2 2026 check:

```text
$4,697 million operating cash flow
- $5,789 million capex
= -$1,092 million free cash flow
```

## Derived values encountered

| Table / period | Fields | Derivation | Source ID |
|---|---|---|---|
| `fact_geographic_revenue`, 2025Q4 | `revenue_m` for all three geographies | FY2025 geographic revenue less nine-month 2025 geographic revenue | `GEO_2025_10K_DERIVED` |
| `fact_quarterly_company`, 2026Q2 | `operating_cash_flow_m`, `capex_m` | H1 2026 disclosed value less Q1 2026 disclosed value | `FIN_Q2_2026_10Q` |
| `fact_quarterly_company`, 2026Q2 | `free_cash_flow_m` | Quarterly operating cash flow less quarterly capex | `FIN_Q2_2026_10Q` |
| `fact_quarterly_company`, 2026Q2 | `gross_margin_pct`, `operating_margin_pct` | Reported profit or income divided by reported total revenue | `FIN_Q2_2026_10Q` |

## Data notes

1. `gross_margin_pct` and `operating_margin_pct` are stored as percentage points: `16.3` means 16.3%, not 0.163. Tableau uses a numeric format with a literal percent suffix.
2. Q4 2025 geography is derived, explicitly flagged, and is visually identified with a † indicator, dashboard footnote, and provenance tooltip fields.
3. Automotive Revenue per Delivery Proxy is a derived operating proxy rather than a disclosed average selling price.
4. `docs/data_dictionary_addendum.json` defines the five provenance fields outside the base dictionary:
   - `fact_quarterly_company.source_financial_id`
   - `fact_quarterly_company.source_operations_id`
   - `fact_vehicle_operations.source_id`
   - `fact_geographic_revenue.derivation_note`
   - `fact_geographic_revenue.source_id`

The addendum and base dictionary provide complete coverage of the workbook fields.

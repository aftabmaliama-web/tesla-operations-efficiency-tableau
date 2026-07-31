# Data Dictionary Addendum

This addendum documents five provenance and derivation fields present in the fact tables. Together with `data/data_dictionary.csv`, it provides complete field coverage for validation and workbook maintenance.

The machine-readable definitions are in `data_dictionary_addendum.json`.

| Table | Field | Definition |
| --- | --- | --- |
| `fact_quarterly_company` | `source_financial_id` | Source-registry foreign key for the authoritative financial disclosure. |
| `fact_quarterly_company` | `source_operations_id` | Source-registry foreign key for the authoritative operations release. |
| `fact_vehicle_operations` | `source_id` | Source-registry foreign key for the authoritative vehicle production and delivery release. |
| `fact_geographic_revenue` | `derivation_note` | Human-readable derivation and provenance note, populated when `derived_flag` is true. |
| `fact_geographic_revenue` | `source_id` | Source-registry foreign key for the authoritative geographic disclosure or registered derivation. |

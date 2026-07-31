# Tesla Operations Efficiency — Tableau

An operations-efficiency case study examining how effectively Tesla converts production capacity into vehicle deliveries and how that performance connects to revenue, margins, cash generation, energy deployment, and geographic revenue.

The analysis covers Q1 2025 through Q2 2026 and uses public Tesla investor-relations and SEC disclosures. The workbook is designed for Tableau Public/Desktop 2026.2.1 while avoiding unnecessary version-specific features.

## Dashboard suite

### Executive Pulse

![Executive Pulse dashboard](tableau/previews/executive_pulse.png)

A 15–20 second operating summary covering deliveries, YoY and QoQ delivery growth, production, production-delivery alignment, margins, free cash flow, energy deployment, and quarterly operating trends.

### Vehicle Operations

![Vehicle Operations dashboard](tableau/previews/vehicle_operations.png)

A diagnostic view of production and deliveries by model group, delivery conversion, inventory build/drawdown signals, model-group contribution, and delivery growth.

### Economics & Geography

![Economics & Geography dashboard](tableau/previews/economics_geography.png)

A financial and geographic view of revenue mix, margins, cash generation, automotive revenue per delivery, energy deployment, and U.S./China/other international revenue.

## Open the workbook

Open [`tableau/tesla_operations_efficiency.twbx`](tableau/tesla_operations_efficiency.twbx) in Tableau Public or Tableau Desktop. The packaged workbook includes its Hyper extract.

The repository also includes the workbook source, extract-building scripts, validation utilities, dashboard previews, documented calculations, source registry, and data dictionary.

## Analytical conventions

- KPI cards dynamically use the latest complete quarter available in the period dimension.
- YoY delivery growth is the primary growth measure; QoQ growth provides near-term context.
- A positive production-delivery gap indicates an inventory build signal, while a negative gap indicates inventory drawdown. Neither direction is inherently favorable or adverse.
- Margin fields remain in authoritative percentage-point form: `17.2` displays as `17.2%`. Basis-point changes multiply percentage-point differences by 100.
- Q4 2025 geographic revenue is marked with a dagger because it is derived from FY2025 less nine-month 2025 reported revenue; the workbook tooltip retains fuller provenance.
- Automotive revenue per delivery is an operating proxy, not a disclosed average selling price.

## Data model and validation

The Tableau extract preserves six logical tables connected through five relationships. Fact tables remain at their native grains rather than being flattened into one table.

The current validation suite reports:

- 47 checks passed
- 0 warnings
- 0 failures
- all eight authoritative source CSVs unchanged from their approved SHA-256 integrity lock

Run the data checks from the repository root:

```powershell
node .\validation\validate_data.mjs
```

Workbook and package checks are available in [`tableau/validate_workbook.ps1`](tableau/validate_workbook.ps1) and [`tableau/validate_packaged_workbook.ps1`](tableau/validate_packaged_workbook.ps1). Detailed methodology and lineage are documented in [`validation/data_validation.md`](validation/data_validation.md), [`data/source_registry.csv`](data/source_registry.csv), and [`data/data_dictionary.csv`](data/data_dictionary.csv).

## Project note

This is an independent analytical project based on public company disclosures. It is not affiliated with or endorsed by Tesla, Inc.

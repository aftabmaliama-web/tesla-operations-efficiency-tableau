# Tesla Operations Efficiency | Tableau

Tableau project tracking Tesla production, deliveries, revenue, margins, cash flow, energy deployment, and geographic revenue from Q1 2025 through Q2 2026.

The data comes from public Tesla investor-relations releases and SEC filings. The workbook targets Tableau Public/Desktop 2026.2.1 and uses standard Tableau features for portability.

## Dashboards

### Executive Pulse

![Executive Pulse dashboard](tableau/previews/executive_pulse.png)

Latest-quarter KPIs and a compact production-versus-deliveries trend. Delivery growth shows YoY as the main value and QoQ as context.

### Vehicle Operations

![Vehicle Operations dashboard](tableau/previews/vehicle_operations.png)

Production, deliveries, conversion, model mix, inventory build/drawdown signals, and delivery growth by model group.

### Economics & Geography

![Economics & Geography dashboard](tableau/previews/economics_geography.png)

Revenue mix, margins, free cash flow, automotive revenue per delivery, energy deployment, and U.S./China/other international revenue.

## Open the workbook

Open [`tableau/tesla_operations_efficiency.twbx`](tableau/tesla_operations_efficiency.twbx) in Tableau Public or Tableau Desktop. The packaged workbook includes the Hyper extract.

The repository also contains the workbook source, extract scripts, validation checks, dashboard previews, calculation notes, source registry, and data dictionary.

## Data conventions

- KPI cards use the latest complete quarter in the period dimension.
- YoY delivery growth is the main growth measure. QoQ growth adds short-term context.
- A positive production-delivery gap indicates inventory build. A negative gap indicates inventory drawdown. Neither direction is automatically good or bad.
- Margins are stored as percentage points. A value of `17.2` displays as `17.2%`. Basis-point changes equal the percentage-point difference multiplied by 100.
- Q4 2025 geographic revenue is marked with a dagger. It equals FY2025 reported revenue less reported revenue for the first nine months of 2025. The tooltip includes the source details.
- Automotive revenue per delivery is an operating proxy, not a reported average selling price.

## Data model and validation

The extract has six logical tables connected by five relationships. Each fact table keeps its original grain and is not flattened into a combined table.

Current validation results:

- 47 checks passed
- 0 warnings
- 0 failures
- all eight source CSVs match the approved SHA-256 hashes

Run the data checks from the repository root:

```powershell
node .\validation\validate_data.mjs
```

Workbook checks are in [`tableau/validate_workbook.ps1`](tableau/validate_workbook.ps1) and [`tableau/validate_packaged_workbook.ps1`](tableau/validate_packaged_workbook.ps1). Data sources and methods are documented in [`validation/data_validation.md`](validation/data_validation.md), [`data/source_registry.csv`](data/source_registry.csv), and [`data/data_dictionary.csv`](data/data_dictionary.csv).

## Note

Independent project based on public company disclosures. Not affiliated with or endorsed by Tesla, Inc.

# Tesla Operations Efficiency Workbook

## Workbook files

- `tesla_operations_efficiency.twbx`: packaged workbook for Tableau Public or Tableau Desktop 2026.2.1
- `tesla_operations_efficiency.twb`: workbook source
- `tesla_operations_efficiency.hyper`: embedded six-table extract
- `previews/`: PNG and SVG dashboard previews

The workbook uses six logical tables connected by five Tableau relationships. The fact tables remain at their native grains; there are no physical joins between them.

## Dashboards

### Executive Pulse

An executive summary of deliveries, delivery growth, production, production-delivery alignment, margins, free cash flow, energy deployment, and the operating-to-financial trend.

### Vehicle Operations

A diagnostic view of production, deliveries, conversion, model-group mix, production-delivery gap, and QoQ/YoY delivery growth.

### Economics & Geography

A financial view covering revenue mix, margins, cash generation, automotive revenue per delivery, energy deployment, and geographic revenue.

## Period handling

KPI cards use `Latest Complete Quarter`, derived from the maximum available `sort_key`. Trend views retain the full quarterly history required for QoQ and YoY comparisons. The active quarter appears in every dashboard header.

## Filters and interactions

- Vehicle Operations: multi-select model-group filter and production-mix selection action
- Economics & Geography: multi-select geography filter and geographic-trend selection action
- Selection actions clear when the selection is removed
- Mixed-unit charts use independently scaled axes identified in their subtitles

## Data conventions

- Margin values are stored as percentage points; `17.2` displays as `17.2%`.
- Basis-point calculations multiply percentage-point differences by 100.
- A positive production-delivery gap indicates an inventory build signal.
- A negative production-delivery gap indicates an inventory drawdown signal.
- Neither gap direction is inherently favorable or adverse.
- Automotive revenue per delivery is a broad operating proxy, not a disclosed average selling price.
- Q4 2025 geographic revenue is derived from FY2025 less nine-month 2025 reported revenue and is marked with `†`.

## Presentation

- Fixed dashboard canvas: 1366 × 850
- Black, white, and neutral-gray foundation
- Red reserved for limited emphasis
- Enlarged KPI values, chart headings, axes, and legends
- Compact labels designed to avoid wrapping at the presentation size

## Validation

The current workbook contains 21 calculated fields, 35 populated worksheets, three dashboards, two filter cards, and two dashboard actions. Data, workbook, and packaged-workbook checks are available in `../validation/` and the two `validate_*.ps1` scripts.

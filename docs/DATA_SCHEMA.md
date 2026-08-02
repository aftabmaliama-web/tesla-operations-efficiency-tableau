# Tesla Tableau Dashboard - Data Schema

## Business question
How efficiently is Tesla converting production capacity into customer deliveries, and what do the resulting operating patterns imply for revenue, margins, cash generation, and geographic performance?

## Scope

- Public Tesla Investor Relations and SEC disclosures
- Quarterly window from Q1 2025 through Q2 2026
- Q4 2025 geographic revenue derived from FY2025 less nine-month 2025 public SEC values and explicitly flagged
- Q2 2026 operating cash flow and capex derived from H1 2026 less Q1 2026; quarterly FCF equals OCF less capex

## Logical model

`dim_period` 1 --- * `fact_quarterly_company`

`dim_period` 1 --- * `fact_vehicle_operations` * --- 1 `dim_model_group`

`dim_period` 1 --- * `fact_geographic_revenue` * --- 1 `dim_geography`

The Tableau model connects fact tables through relationships. Each fact remains at its native grain, avoiding measure duplication from a physical master join.

## Tables

### dim_period
One row per quarter. Primary key: `quarter_id`.

### dim_model_group
Two model groups: Model 3/Y and Other Models. Primary key: `model_group_id`.

### dim_geography
Three Tesla reporting geographies: United States, China, Other International. Primary key: `geography_id`.

### fact_quarterly_company
One row per quarter. Company-level financial and energy-deployment metrics.

### fact_vehicle_operations
One row per quarter x model group. Production, deliveries, and lease-accounting share.

### fact_geographic_revenue
One row per quarter x geography. Revenue by sales location.

## Core Tableau calculated fields
- Total Deliveries = SUM([deliveries_units])
- Total Production = SUM([production_units])
- Production-Delivery Gap = SUM([production_units]) - SUM([deliveries_units])
- Production-Delivery Gap % = Production-Delivery Gap / Total Production
- Delivery Growth QoQ = current quarter deliveries / prior-quarter deliveries - 1
- Delivery Growth YoY = current quarter deliveries / prior-year same-quarter deliveries - 1
- Delivery Conversion Ratio = Total Deliveries / Total Production
- Gross Margin Change (bps) = ([gross_margin_pct] - LOOKUP([gross_margin_pct], -4)) * 100
- Operating Margin Change (bps) = ([operating_margin_pct] - LOOKUP([operating_margin_pct], -4)) * 100
- Automotive Revenue per Delivery Proxy = SUM([automotive_revenue_m]) * 1000000 / Total Deliveries
- Geographic Revenue Share = SUM([revenue_m]) / { FIXED [quarter_id] : SUM([revenue_m]) }
- FCF Margin = [free_cash_flow_m] / [total_revenue_m]
- Energy Deployment Growth QoQ = current quarter GWh / prior quarter GWh - 1

`Automotive Revenue per Delivery Proxy` divides reported automotive revenue by deliveries. Tesla does not report it as an average selling price, so the field name and dashboard label retain `Proxy`.

## Dashboard architecture
1. Executive Pulse
2. Vehicle Operations
3. Economics & Geography

The dashboard is an operating-efficiency analysis with balanced financial interpretation. Valuation, forecasting, and stock analysis are outside its scope.

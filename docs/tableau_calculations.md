# Tableau Calculated-Field Specification

These fields support the operating-efficiency analysis. They use the logical relationship model described in `DATA_SCHEMA.md`; the fact tables remain separate.

## Shared implementation rules

- Use `dim_period.sort_key` in ascending order for all quarterly table calculations.
- When a view includes model group, compute delivery table calculations along quarter and restart for each model group.
- When a view includes geography, compute share along geography and restart for each quarter.
- Company margins in the CSV are percentage points. A raw value of `16.3` means 16.3%; the workbook uses a numeric format with a literal `%` suffix.
- Ratio and growth calculations return decimal fractions and use Tableau's percentage format.
- Current-quarter KPI cards filter to one quarter, while trend views retain the full period window needed by `LOOKUP`.

## 1. Total Production

```tableau
SUM([production_units])
```

Format: `#,##0` vehicles.  
Grain: additive across model group and quarter.

## 2. Total Deliveries

```tableau
SUM([deliveries_units])
```

Format: `#,##0` vehicles.  
Grain: additive across model group and quarter.

## 3. Production-Delivery Gap

```tableau
[Total Production] - [Total Deliveries]
```

Format: `#,##0` vehicles.  
Interpretation: positive means an inventory build signal; negative means an inventory drawdown signal. Neither condition is inherently adverse.

## 4. Production-Delivery Gap %

```tableau
IF [Total Production] = 0 THEN
    NULL
ELSE
    [Production-Delivery Gap] / [Total Production]
END
```

Format: `0.0%`.  
Negative results are valid operating observations.

## 5. Delivery Conversion Ratio

```tableau
IF [Total Production] = 0 THEN
    NULL
ELSE
    [Total Deliveries] / [Total Production]
END
```

Format: `0.0%`.  
Values above 100% can be economically valid when deliveries draw down prior-period inventory.

## 6. Delivery Growth QoQ

```tableau
IF ISNULL(LOOKUP(SUM([deliveries_units]), -1))
   OR LOOKUP(SUM([deliveries_units]), -1) = 0 THEN
    NULL
ELSE
    SUM([deliveries_units])
    / LOOKUP(SUM([deliveries_units]), -1)
    - 1
END
```

Format: `0.0%`.  
Table calculation: address `quarter_label` ordered by `sort_key`; partition by model group only when model group is in the view.

## 7. Delivery Growth YoY

```tableau
IF ISNULL(LOOKUP(SUM([deliveries_units]), -4))
   OR LOOKUP(SUM([deliveries_units]), -4) = 0 THEN
    NULL
ELSE
    SUM([deliveries_units])
    / LOOKUP(SUM([deliveries_units]), -4)
    - 1
END
```

Format: `0.0%`.  
Table calculation: address `quarter_label` ordered by `sort_key`. The current six-quarter window produces YoY results only for Q1 and Q2 2026.

## 8. Gross Margin Change in bps

```tableau
(AVG([gross_margin_pct])
 - LOOKUP(AVG([gross_margin_pct]), -4))
* 100
```

Format: `#,##0 "bps"`.  
The source is in percentage points, so a 1.0-point change equals 100 basis points.

## 9. Operating Margin Change in bps

```tableau
(AVG([operating_margin_pct])
 - LOOKUP(AVG([operating_margin_pct]), -4))
* 100
```

Format: `#,##0 "bps"`.  
Table calculation: address quarter; use the same ordering and partitioning as the gross-margin calculation.

## 10. Automotive Revenue per Delivery Proxy

```tableau
IF SUM([deliveries_units]) = 0 THEN
    NULL
ELSE
    SUM([automotive_revenue_m]) * 1000000
    / SUM([deliveries_units])
END
```

Format: `$#,##0` per vehicle.  
This field is used at quarterly grain or with a single-quarter filter. It is a broad revenue-per-delivery proxy that includes Tesla's disclosed automotive revenue categories rather than a disclosed average selling price. Every label retains `Proxy`.

## 11. Geographic Revenue Share

```tableau
IF { FIXED [quarter_id] : SUM([revenue_m]) } = 0 THEN
    NULL
ELSE
    SUM([revenue_m])
    / { FIXED [quarter_id] : SUM([revenue_m]) }
END
```

Format: `0.0%`.  
The fixed quarterly denominator keeps the share calculation stable when the view is filtered by geography. Geographic categories remain United States, China, and Other International.

## 12. FCF Margin

```tableau
IF SUM([total_revenue_m]) = 0 THEN
    NULL
ELSE
    SUM([free_cash_flow_m])
    / SUM([total_revenue_m])
END
```

Format: `0.0%`.  
Negative values are valid. Display Q2 2026 as negative rather than suppressing it.

## 13. Energy Deployment Growth QoQ

```tableau
IF ISNULL(LOOKUP(SUM([energy_storage_deployed_gwh]), -1))
   OR LOOKUP(SUM([energy_storage_deployed_gwh]), -1) = 0 THEN
    NULL
ELSE
    SUM([energy_storage_deployed_gwh])
    / LOOKUP(SUM([energy_storage_deployed_gwh]), -1)
    - 1
END
```

Format: `0.0%`.  
Table calculation: address quarter ordered by `sort_key`.

## 14. Production-Delivery Signal

```tableau
IF [Total Production] > [Total Deliveries] THEN
    "Inventory build signal"
ELSEIF [Total Production] < [Total Deliveries] THEN
    "Inventory drawdown signal"
ELSE
    "Balanced"
END
```

The field uses neutral visual semantics without good/bad red-green encoding.

## 15. Latest Delivery Growth YoY

```tableau
IF SUM(
    IF [sort_key] = { FIXED : MAX([sort_key]) } - 4
    THEN [deliveries_units]
    END
) = 0 THEN
    NULL
ELSE
    SUM(
        IF [sort_key] = { FIXED : MAX([sort_key]) }
        THEN [deliveries_units]
        END
    )
    /
    SUM(
        IF [sort_key] = { FIXED : MAX([sort_key]) } - 4
        THEN [deliveries_units]
        END
    )
    - 1
END
```

Format: `0.0%`. This is the primary delivery-growth value in the Executive Pulse snapshot.

## 16. Latest Delivery Growth QoQ

```tableau
IF SUM(
    IF [sort_key] = { FIXED : MAX([sort_key]) } - 1
    THEN [deliveries_units]
    END
) = 0 THEN
    NULL
ELSE
    SUM(
        IF [sort_key] = { FIXED : MAX([sort_key]) }
        THEN [deliveries_units]
        END
    )
    /
    SUM(
        IF [sort_key] = { FIXED : MAX([sort_key]) } - 1
        THEN [deliveries_units]
        END
    )
    - 1
END
```

Format: `0.0%`. This is secondary context beneath the YoY value.

## 17. Latest FCF Margin

```tableau
IF SUM(
    IF [sort_key] = { FIXED : MAX([sort_key]) }
    THEN [total_revenue_m]
    END
) = 0 THEN
    NULL
ELSE
    SUM(
        IF [sort_key] = { FIXED : MAX([sort_key]) }
        THEN [free_cash_flow_m]
        END
    )
    /
    SUM(
        IF [sort_key] = { FIXED : MAX([sort_key]) }
        THEN [total_revenue_m]
        END
    )
END
```

Format: `0.0%`. Negative results remain visible.

## 18. Latest Automotive Revenue per Delivery Proxy

```tableau
IF SUM(
    IF [sort_key] = { FIXED : MAX([sort_key]) }
    THEN [deliveries_units]
    END
) = 0 THEN
    NULL
ELSE
    SUM(
        IF [sort_key] = { FIXED : MAX([sort_key]) }
        THEN [automotive_revenue_m]
        END
    )
    * 1000000
    /
    SUM(
        IF [sort_key] = { FIXED : MAX([sort_key]) }
        THEN [deliveries_units]
        END
    )
END
```

Format: `$#,##0` per vehicle. The label retains `Proxy` and distinguishes the result from a disclosed average selling price.

## 19. Latest Complete Quarter

```tableau
[sort_key] = { FIXED : MAX([sort_key]) }
```

This Boolean is limited to KPI cards; trend sheets retain the prior quarters required for comparison.

## 20. Latest Quarter Label

```tableau
MIN(
    IF [sort_key] = { FIXED : MAX([sort_key]) }
    THEN [quarter_label]
    END
)
```

Show this field in the header of all three dashboards so the active KPI period is visible after each data refresh.

## 21. Latest Executive Insight

```tableau
IF SUM(
    IF [sort_key] = { FIXED : MAX([sort_key]) }
    THEN [deliveries_units]
    END
) > SUM(
    IF [sort_key] = { FIXED : MAX([sort_key]) }
    THEN [production_units]
    END
) THEN
    "Latest quarter deliveries exceeded production, indicating an inventory drawdown signal."
ELSEIF SUM(
    IF [sort_key] = { FIXED : MAX([sort_key]) }
    THEN [production_units]
    END
) > SUM(
    IF [sort_key] = { FIXED : MAX([sort_key]) }
    THEN [deliveries_units]
    END
) THEN
    "Latest quarter production exceeded deliveries, indicating an inventory build signal."
ELSE
    "Latest quarter production and deliveries were balanced."
END
```

This narrative is derived directly from the same production and delivery records as the gap KPI and deliberately avoids adverse/favorable color semantics.

## Recommended supporting field

### Geography value status

```tableau
IF [derived_flag] THEN
    "Derived from public SEC disclosures"
ELSE
    "Directly disclosed quarterly value"
END
```

Place this field and `derivation_note` in geography tooltips so Q4 2025 remains identifiable.

## Relationship model

| From | To | Relationship field |
|---|---|---|
| `dim_period` | `fact_quarterly_company` | `quarter_id` |
| `dim_period` | `fact_vehicle_operations` | `quarter_id` |
| `dim_model_group` | `fact_vehicle_operations` | `model_group_id` |
| `dim_period` | `fact_geographic_revenue` | `quarter_id` |
| `dim_geography` | `fact_geographic_revenue` | `geography_id` |

All facts remain separate logical tables. The company, vehicle, and geography tables have different grains, and a physical master join would duplicate measures.

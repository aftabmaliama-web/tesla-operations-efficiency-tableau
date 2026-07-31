import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.join(scriptDir, "tesla_operations_efficiency.twb");
const hyperFileName = "tesla_operations_efficiency.hyper";

const tables = [
  {
    name: "dim_period",
    file: "dim_period.csv",
    columns: [
      ["quarter_id", "string", "dimension", "nominal"],
      ["quarter_label", "string", "dimension", "nominal"],
      ["year", "integer", "dimension", "ordinal"],
      ["quarter_num", "integer", "dimension", "ordinal"],
      ["period_start", "date", "dimension", "ordinal"],
      ["period_end", "date", "dimension", "ordinal"],
      ["sort_key", "integer", "dimension", "ordinal"],
    ],
  },
  {
    name: "dim_model_group",
    file: "dim_model_group.csv",
    columns: [
      ["model_group_id", "string", "dimension", "nominal"],
      ["model_group_name", "string", "dimension", "nominal"],
    ],
  },
  {
    name: "dim_geography",
    file: "dim_geography.csv",
    columns: [
      ["geography_id", "string", "dimension", "nominal"],
      ["geography_name", "string", "dimension", "nominal"],
    ],
  },
  {
    name: "fact_quarterly_company",
    file: "fact_quarterly_company.csv",
    columns: [
      ["quarter_id", "string", "dimension", "nominal"],
      ["automotive_revenue_m", "real", "measure", "quantitative"],
      ["total_revenue_m", "real", "measure", "quantitative"],
      ["energy_revenue_m", "real", "measure", "quantitative"],
      ["services_other_revenue_m", "real", "measure", "quantitative"],
      ["gross_profit_m", "real", "measure", "quantitative"],
      ["gross_margin_pct", "real", "measure", "quantitative"],
      ["operating_income_m", "real", "measure", "quantitative"],
      ["operating_margin_pct", "real", "measure", "quantitative"],
      ["operating_cash_flow_m", "real", "measure", "quantitative"],
      ["capex_m", "real", "measure", "quantitative"],
      ["free_cash_flow_m", "real", "measure", "quantitative"],
      ["cash_and_short_term_investments_m", "real", "measure", "quantitative"],
      ["energy_storage_deployed_gwh", "real", "measure", "quantitative"],
      ["source_financial_id", "string", "dimension", "nominal"],
      ["source_operations_id", "string", "dimension", "nominal"],
    ],
  },
  {
    name: "fact_vehicle_operations",
    file: "fact_vehicle_operations.csv",
    columns: [
      ["quarter_id", "string", "dimension", "nominal"],
      ["model_group_id", "string", "dimension", "nominal"],
      ["production_units", "integer", "measure", "quantitative"],
      ["deliveries_units", "integer", "measure", "quantitative"],
      ["lease_accounting_pct", "real", "measure", "quantitative"],
      ["source_id", "string", "dimension", "nominal"],
    ],
  },
  {
    name: "fact_geographic_revenue",
    file: "fact_geographic_revenue.csv",
    columns: [
      ["quarter_id", "string", "dimension", "nominal"],
      ["geography_id", "string", "dimension", "nominal"],
      ["revenue_m", "real", "measure", "quantitative"],
      ["derived_flag", "boolean", "dimension", "nominal"],
      ["derivation_note", "string", "dimension", "nominal"],
      ["source_id", "string", "dimension", "nominal"],
    ],
  },
];

const relationships = [
  ["dim_period", "quarter_id", "fact_quarterly_company", "quarter_id"],
  ["dim_period", "quarter_id", "fact_vehicle_operations", "quarter_id"],
  ["dim_model_group", "model_group_id", "fact_vehicle_operations", "model_group_id"],
  ["dim_period", "quarter_id", "fact_geographic_revenue", "quarter_id"],
  ["dim_geography", "geography_id", "fact_geographic_revenue", "geography_id"],
];

const calculations = [
  {
    caption: "Total Production",
    datatype: "integer",
    formula: "[production_units]",
  },
  {
    caption: "Total Deliveries",
    datatype: "integer",
    formula: "[deliveries_units]",
  },
  {
    caption: "Production-Delivery Gap",
    datatype: "integer",
    formula: "[production_units] - [deliveries_units]",
  },
  {
    caption: "Production-Delivery Gap %",
    datatype: "real",
    formula:
      "IF SUM([production_units]) = 0 THEN NULL ELSE (SUM([production_units]) - SUM([deliveries_units])) / SUM([production_units]) END",
  },
  {
    caption: "Delivery Conversion Ratio",
    datatype: "real",
    formula:
      "IF SUM([production_units]) = 0 THEN NULL ELSE SUM([deliveries_units]) / SUM([production_units]) END",
  },
  {
    caption: "Delivery Growth QoQ",
    datatype: "real",
    formula:
      "IF ISNULL(LOOKUP(SUM([deliveries_units]), -1)) OR LOOKUP(SUM([deliveries_units]), -1) = 0 THEN NULL ELSE SUM([deliveries_units]) / LOOKUP(SUM([deliveries_units]), -1) - 1 END",
  },
  {
    caption: "Delivery Growth YoY",
    datatype: "real",
    formula:
      "IF ISNULL(LOOKUP(SUM([deliveries_units]), -4)) OR LOOKUP(SUM([deliveries_units]), -4) = 0 THEN NULL ELSE SUM([deliveries_units]) / LOOKUP(SUM([deliveries_units]), -4) - 1 END",
  },
  {
    caption: "Gross Margin Change in bps",
    datatype: "real",
    formula:
      "(AVG([gross_margin_pct]) - LOOKUP(AVG([gross_margin_pct]), -4)) * 100",
  },
  {
    caption: "Operating Margin Change in bps",
    datatype: "real",
    formula:
      "(AVG([operating_margin_pct]) - LOOKUP(AVG([operating_margin_pct]), -4)) * 100",
  },
  {
    caption: "Automotive Revenue per Delivery Proxy",
    datatype: "real",
    formula:
      "IF SUM([deliveries_units]) = 0 THEN NULL ELSE SUM([automotive_revenue_m]) * 1000000 / SUM([deliveries_units]) END",
  },
  {
    caption: "Geographic Revenue Share",
    datatype: "real",
    formula:
      "IF { FIXED [quarter_id] : SUM([revenue_m]) } = 0 THEN NULL ELSE SUM([revenue_m]) / { FIXED [quarter_id] : SUM([revenue_m]) } END",
  },
  {
    caption: "FCF Margin",
    datatype: "real",
    formula:
      "IF SUM([total_revenue_m]) = 0 THEN NULL ELSE SUM([free_cash_flow_m]) / SUM([total_revenue_m]) END",
  },
  {
    caption: "Energy Deployment Growth QoQ",
    datatype: "real",
    formula:
      "IF ISNULL(LOOKUP(SUM([energy_storage_deployed_gwh]), -1)) OR LOOKUP(SUM([energy_storage_deployed_gwh]), -1) = 0 THEN NULL ELSE SUM([energy_storage_deployed_gwh]) / LOOKUP(SUM([energy_storage_deployed_gwh]), -1) - 1 END",
  },
  {
    caption: "Production-Delivery Signal",
    datatype: "string",
    role: "dimension",
    type: "nominal",
    formula:
      "IF SUM([production_units]) > SUM([deliveries_units]) THEN \"Inventory build signal\" ELSEIF SUM([production_units]) < SUM([deliveries_units]) THEN \"Inventory drawdown signal\" ELSE \"Balanced\" END",
  },
  {
    caption: "Latest Delivery Growth YoY",
    datatype: "real",
    formula:
      "IF SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } - 4 THEN [deliveries_units] END) = 0 THEN NULL ELSE SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [deliveries_units] END) / SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } - 4 THEN [deliveries_units] END) - 1 END",
  },
  {
    caption: "Latest Delivery Growth QoQ",
    datatype: "real",
    formula:
      "IF SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } - 1 THEN [deliveries_units] END) = 0 THEN NULL ELSE SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [deliveries_units] END) / SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } - 1 THEN [deliveries_units] END) - 1 END",
  },
  {
    caption: "Latest FCF Margin",
    datatype: "real",
    formula:
      "IF SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [total_revenue_m] END) = 0 THEN NULL ELSE SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [free_cash_flow_m] END) / SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [total_revenue_m] END) END",
  },
  {
    caption: "Latest Automotive Revenue per Delivery Proxy",
    datatype: "real",
    formula:
      "IF SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [deliveries_units] END) = 0 THEN NULL ELSE SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [automotive_revenue_m] END) * 1000000 / SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [deliveries_units] END) END",
  },
  {
    caption: "Latest Complete Quarter",
    datatype: "boolean",
    role: "dimension",
    type: "nominal",
    aggregate: false,
    formula: "[sort_key] = { FIXED : MAX([sort_key]) }",
  },
  {
    caption: "Latest Quarter Label",
    datatype: "string",
    role: "dimension",
    type: "nominal",
    formula:
      "MIN(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [quarter_label] END)",
  },
  {
    caption: "Latest Executive Insight",
    datatype: "string",
    role: "dimension",
    type: "nominal",
    formula:
      "IF SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [deliveries_units] END) > SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [production_units] END) THEN \"Deliveries exceeded production in the latest quarter, indicating an inventory drawdown signal. This condition is not inherently favorable or adverse.\" ELSEIF SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [deliveries_units] END) < SUM(IF [sort_key] = { FIXED : MAX([sort_key]) } THEN [production_units] END) THEN \"Production exceeded deliveries in the latest quarter, indicating an inventory build signal. This condition is not inherently favorable or adverse.\" ELSE \"Production and deliveries were balanced in the latest quarter.\" END",
  },
];

const worksheetSpecs = [
  { name: "Shared - Latest Quarter Label", type: "text", measure: "Latest Quarter Label", markFontSize: 22 },
  { name: "Executive KPI - Total Deliveries", displayTitle: "DELIVERIES", displaySubtitle: "Latest quarter", type: "text", measure: "Total Deliveries", filterLatest: true },
  { name: "Executive KPI - Delivery Growth YoY", displayTitle: "DELIVERY GROWTH", displaySubtitle: "YoY headline", type: "text", measure: "Latest Delivery Growth YoY" },
  { name: "Executive KPI - Delivery Growth QoQ", displayTitle: "QOQ CONTEXT", type: "text", measure: "Latest Delivery Growth QoQ", markFontSize: 19 },
  { name: "Executive KPI - Total Production", displayTitle: "PRODUCTION", displaySubtitle: "Latest quarter", type: "text", measure: "Total Production", filterLatest: true },
  { name: "Executive KPI - Gap Signal", displayTitle: "P–D GAP", displaySubtitle: "Latest quarter", type: "text", measure: "Production-Delivery Gap", filterLatest: true, markFontSize: 22 },
  { name: "Executive KPI - Gross Margin", displayTitle: "GROSS MARGIN", displaySubtitle: "Percentage points", type: "text", measure: "gross_margin_pct", aggregation: "Avg", filterLatest: true },
  { name: "Executive KPI - Operating Margin", displayTitle: "OPERATING MARGIN", displaySubtitle: "Percentage points", type: "text", measure: "operating_margin_pct", aggregation: "Avg", filterLatest: true },
  { name: "Executive KPI - Free Cash Flow", displayTitle: "FREE CASH FLOW", displaySubtitle: "Latest quarter · USD millions", type: "text", measure: "free_cash_flow_m", filterLatest: true },
  { name: "Executive KPI - Energy Storage", displayTitle: "ENERGY DEPLOYED", displaySubtitle: "Latest quarter · GWh", type: "text", measure: "energy_storage_deployed_gwh", filterLatest: true },
  { name: "Executive - Production vs Deliveries", displayTitle: "Production vs Deliveries", displaySubtitle: "Quarterly vehicle units", type: "combo", x: "period_start", measures: ["Total Production", "Total Deliveries"], marks: ["Bar", "Line"] },
  { name: "Executive - Operations to Economics", displayTitle: "Operations to Economics", displaySubtitle: "Revenue and free cash flow · USD millions", type: "combo", x: "period_start", measures: ["total_revenue_m", "free_cash_flow_m"], marks: ["Bar", "Line"] },
  { name: "Executive - Latest Insight", displayTitle: "EXECUTIVE SUMMARY", type: "text", measure: "Latest Executive Insight", markFontSize: 14, markFontWeight: "normal" },

  { name: "Vehicle - Production vs Deliveries", displayTitle: "Production vs Deliveries", displaySubtitle: "Quarterly vehicle units", type: "combo", x: "period_start", measures: ["Total Production", "Total Deliveries"], marks: ["Bar", "Line"] },
  { name: "Vehicle - Conversion Ratio", displayTitle: "Delivery Conversion Ratio", displaySubtitle: "Deliveries ÷ production", type: "line", x: "period_start", measure: "Delivery Conversion Ratio" },
  { name: "Vehicle - Production Mix", displayTitle: "Production Mix", displaySubtitle: "Model-group contribution to total production", type: "stacked", x: "period_start", measure: "Total Production", color: "model_group_name" },
  { name: "Vehicle - Delivery Mix", displayTitle: "Delivery Mix", displaySubtitle: "Model-group contribution to total deliveries", type: "stacked", x: "period_start", measure: "Total Deliveries", color: "model_group_name" },
  { name: "Vehicle - Gap by Model Group", displayTitle: "Production–Delivery Gap by Model Group", displaySubtitle: "Above zero: inventory build · below zero: inventory drawdown", type: "stacked", x: "period_start", measure: "Production-Delivery Gap", color: "model_group_name", tooltipFields: ["Production-Delivery Gap %", "Production-Delivery Signal"] },
  { name: "Vehicle - Delivery Growth", displayTitle: "Delivery Growth", displaySubtitle: "YoY headline · QoQ comparison", type: "combo", x: "period_start", measures: ["Delivery Growth YoY", "Delivery Growth QoQ"], marks: ["Line", "Line"] },

  { name: "Economics KPI - Total Revenue", displayTitle: "REVENUE", displaySubtitle: "Latest quarter · USD millions", type: "text", measure: "total_revenue_m", filterLatest: true, markFontSize: 22 },
  { name: "Economics KPI - Automotive Revenue", displayTitle: "AUTOMOTIVE", displaySubtitle: "Latest quarter · USD millions", type: "text", measure: "automotive_revenue_m", filterLatest: true, markFontSize: 22 },
  { name: "Economics KPI - Energy Revenue", displayTitle: "ENERGY", displaySubtitle: "Latest quarter · USD millions", type: "text", measure: "energy_revenue_m", filterLatest: true, markFontSize: 22 },
  { name: "Economics KPI - Services Revenue", displayTitle: "SERVICES", displaySubtitle: "Latest quarter · USD millions", type: "text", measure: "services_other_revenue_m", filterLatest: true, markFontSize: 22 },
  { name: "Economics KPI - Gross Margin", displayTitle: "GROSS MARGIN", displaySubtitle: "Percentage points", type: "text", measure: "gross_margin_pct", aggregation: "Avg", filterLatest: true, markFontSize: 22 },
  { name: "Economics KPI - Operating Margin", displayTitle: "OPERATING MARGIN", displaySubtitle: "Percentage points", type: "text", measure: "operating_margin_pct", aggregation: "Avg", filterLatest: true, markFontSize: 22 },
  { name: "Economics KPI - Free Cash Flow", displayTitle: "FREE CASH FLOW", displaySubtitle: "Latest quarter · USD millions", type: "text", measure: "free_cash_flow_m", filterLatest: true, markFontSize: 22 },
  { name: "Economics KPI - FCF Margin", displayTitle: "FCF MARGIN", displaySubtitle: "Latest quarter", type: "text", measure: "Latest FCF Margin", markFontSize: 22 },
  { name: "Economics KPI - Auto Revenue per Delivery", displayTitle: "AUTO REV. / DELIVERY", displaySubtitle: "Proxy · not a disclosed ASP", type: "text", measure: "Latest Automotive Revenue per Delivery Proxy", markFontSize: 21 },
  { name: "Economics - Revenue Trends", displayTitle: "Revenue Mix", displaySubtitle: "Quarterly revenue components · USD millions", type: "combo", x: "period_start", measures: ["total_revenue_m", "automotive_revenue_m", "energy_revenue_m", "services_other_revenue_m"], marks: ["Line", "Line", "Line", "Line"] },
  { name: "Economics - Margin Trends", displayTitle: "Margin Trends", displaySubtitle: "Reported percentage-point margins", type: "combo", x: "period_start", measures: ["gross_margin_pct", "operating_margin_pct"], aggregations: ["Avg", "Avg"], marks: ["Line", "Line"] },
  { name: "Economics - FCF and FCF Margin", displayTitle: "FCF & FCF Margin", displaySubtitle: "Independent axes · USD millions and margin", type: "combo", x: "period_start", measures: ["free_cash_flow_m", "FCF Margin"], marks: ["Bar", "Line"] },
  { name: "Economics - Auto Revenue per Delivery Proxy", displayTitle: "Auto Revenue / Delivery Proxy", displaySubtitle: "Quarterly proxy · not a disclosed ASP", type: "line", x: "period_start", measure: "Automotive Revenue per Delivery Proxy" },
  { name: "Economics - Energy Deployments", displayTitle: "Energy Deployments & Growth", displaySubtitle: "Independent axes · GWh and QoQ growth", type: "combo", x: "period_start", measures: ["energy_storage_deployed_gwh", "Energy Deployment Growth QoQ"], marks: ["Bar", "Line"] },
  { name: "Economics - Geographic Revenue Share", displayTitle: "Geographic Revenue Share†", displaySubtitle: "Q4 2025 derived · percent of quarterly revenue", type: "stacked", x: "period_start", measure: "Geographic Revenue Share", color: "geography_name", tooltipFields: ["derived_flag", "derivation_note", "source_id (fact_geographic_revenue.csv)"] },
  { name: "Economics - Geographic Revenue Trend", displayTitle: "Geographic Revenue Trend†", displaySubtitle: "U.S. / China / Other International · USD millions", type: "stacked", x: "period_start", measure: "revenue_m", color: "geography_name", tooltipFields: ["derived_flag", "derivation_note", "source_id (fact_geographic_revenue.csv)"] },
];

const pages = [
  {
    name: "Executive Pulse",
    latestQuarterContext: { x: 84000, y: 700, w: 15000, h: 7600 },
    sheets: [
      ["Executive KPI - Total Deliveries", 1000, 10500, 11500, 22000],
      ["Executive KPI - Delivery Growth YoY", 13500, 10500, 11500, 13500],
      ["Executive KPI - Delivery Growth QoQ", 13500, 24000, 11500, 8500, true],
      ["Executive KPI - Total Production", 26000, 10500, 11500, 22000],
      ["Executive KPI - Gap Signal", 38500, 10500, 13000, 22000, true],
      ["Executive KPI - Gross Margin", 52500, 10500, 10500, 22000],
      ["Executive KPI - Operating Margin", 64000, 10500, 10500, 22000],
      ["Executive KPI - Free Cash Flow", 75500, 10500, 10500, 22000],
      ["Executive KPI - Energy Storage", 86500, 10500, 12500, 22000],
      ["Executive - Production vs Deliveries", 1000, 35500, 60500, 37500],
      ["Executive - Operations to Economics", 63000, 35500, 36000, 37500],
      ["Executive - Latest Insight", 1000, 74500, 98000, 22500, true],
    ],
  },
  {
    name: "Vehicle Operations",
    latestQuarterContext: { x: 65000, y: 700, w: 12000, h: 7600 },
    sheets: [
      ["Vehicle - Production vs Deliveries", 1000, 10500, 64000, 30000],
      ["Vehicle - Conversion Ratio", 66500, 10500, 32500, 30000],
      ["Vehicle - Production Mix", 1000, 42500, 48000, 26000],
      ["Vehicle - Delivery Mix", 51000, 42500, 48000, 26000],
      ["Vehicle - Gap by Model Group", 1000, 70500, 48000, 27500],
      ["Vehicle - Delivery Growth", 51000, 70500, 48000, 27500],
    ],
    filter: {
      field: "model_group_name",
      caption: "Model group",
      sheet: "Vehicle - Production Mix",
    },
  },
  {
    name: "Economics & Geography",
    latestQuarterContext: { x: 65000, y: 700, w: 12000, h: 7600 },
    sheets: [
      ["Economics KPI - Total Revenue", 1000, 9500, 9800, 14500],
      ["Economics KPI - Automotive Revenue", 11800, 9500, 9800, 14500],
      ["Economics KPI - Energy Revenue", 22600, 9500, 9800, 14500],
      ["Economics KPI - Services Revenue", 33400, 9500, 9800, 14500],
      ["Economics KPI - Gross Margin", 44200, 9500, 9800, 14500],
      ["Economics KPI - Operating Margin", 55000, 9500, 9800, 14500],
      ["Economics KPI - Free Cash Flow", 65800, 9500, 9800, 14500],
      ["Economics KPI - FCF Margin", 76600, 9500, 9800, 14500],
      ["Economics KPI - Auto Revenue per Delivery", 87400, 9500, 11600, 14500],
      ["Economics - Revenue Trends", 1000, 26000, 48000, 25500],
      ["Economics - Margin Trends", 51000, 26000, 48000, 25500],
      ["Economics - FCF and FCF Margin", 1000, 53500, 31000, 20000],
      ["Economics - Auto Revenue per Delivery Proxy", 34000, 53500, 31000, 20000],
      ["Economics - Energy Deployments", 67000, 53500, 32000, 20000],
      ["Economics - Geographic Revenue Share", 1000, 75500, 31000, 20500],
      ["Economics - Geographic Revenue Trend", 34000, 75500, 65000, 20500],
    ],
    filter: {
      field: "geography_name",
      caption: "Geography",
      sheet: "Economics - Geographic Revenue Trend",
    },
    footnote:
      "\u2020 Q4 2025 geographic revenue derived from FY2025 less 9M 2025 reported revenue.",
  },
];

const interactions = [
  {
    caption: "Filter Vehicle Operations by selected model group",
    dashboard: "Vehicle Operations",
    source: "Vehicle - Production Mix",
  },
  {
    caption: "Filter Economics and Geography by selected geography",
    dashboard: "Economics & Geography",
    source: "Economics - Geographic Revenue Trend",
  },
];

function hash32(seed) {
  return crypto.createHash("sha256").update(seed).digest("hex").slice(0, 32);
}

function uuidFromSeed(seed) {
  const bytes = Buffer.from(crypto.createHash("sha256").update(seed).digest().subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex").toUpperCase();
  return `{${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}}`;
}

function xmlEscape(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("'", "&apos;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function titleCase(value) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function indent(level, text) {
  const prefix = "  ".repeat(level);
  return text
    .split("\n")
    .map((line) => `${prefix}${line}`)
    .join("\n");
}

const datasourceName = `federated.${hash32("tesla-executive-data-model")}`;
const connectionName = `textscan.${hash32("tesla-data-directory")}`;
for (const table of tables) {
  table.objectId = `${table.file}_${hash32(`object:${table.file}`).toUpperCase()}`;
}

const columnOwners = new Map();
for (const table of tables) {
  for (const [column] of table.columns) {
    if (!columnOwners.has(column)) {
      columnOwners.set(column, []);
    }
    columnOwners.get(column).push(table.file);
  }
}

function localName(table, column) {
  const owners = columnOwners.get(column);
  return owners.length === 1 || owners[0] === table.file
    ? column
    : `${column} (${table.file})`;
}

function metadataRemoteType(datatype) {
  return {
    string: "129",
    integer: "20",
    real: "5",
    date: "133",
    boolean: "11",
  }[datatype];
}

function metadataAggregation(datatype) {
  if (datatype === "date") return "Year";
  if (datatype === "integer" || datatype === "real") return "Sum";
  return "Count";
}

function relationXml(table, level) {
  const lines = [
    `<relation connection='${connectionName}' name='${xmlEscape(table.file)}' table='[${xmlEscape(table.file.replaceAll(".", "#"))}]' type='table'>`,
    "  <columns character-set='UTF-8' header='yes' locale='en_US' separator=','>",
    ...table.columns.map(
      ([column, datatype], ordinal) =>
        `    <column datatype='${datatype}' name='${xmlEscape(column)}' ordinal='${ordinal}' />`,
    ),
    "  </columns>",
    "</relation>",
  ];
  return indent(level, lines.join("\n"));
}

function capabilityXml(table) {
  return [
    "          <metadata-record class='capability'>",
    "            <remote-name />",
    "            <remote-type>0</remote-type>",
    `            <parent-name>[${xmlEscape(table.file)}]</parent-name>`,
    "            <remote-alias />",
    "            <aggregation>Count</aggregation>",
    "            <contains-null>true</contains-null>",
    "            <attributes>",
    "              <attribute datatype='string' name='character-set'>&quot;UTF-8&quot;</attribute>",
    "              <attribute datatype='string' name='collation'>&quot;en_US&quot;</attribute>",
    "              <attribute datatype='string' name='field-delimiter'>&quot;,&quot;</attribute>",
    "              <attribute datatype='string' name='header-row'>&quot;true&quot;</attribute>",
    "              <attribute datatype='string' name='locale'>&quot;en_US&quot;</attribute>",
    "              <attribute datatype='string' name='single-char'>&quot;&quot;</attribute>",
    "            </attributes>",
    "          </metadata-record>",
  ].join("\n");
}

let globalOrdinal = 0;
function metadataColumnXml(table, column) {
  const [remoteName, datatype] = column;
  const logicalName = localName(table, remoteName);
  const lines = [
    "          <metadata-record class='column'>",
    `            <remote-name>${xmlEscape(remoteName)}</remote-name>`,
    `            <remote-type>${metadataRemoteType(datatype)}</remote-type>`,
    `            <local-name>[${xmlEscape(logicalName)}]</local-name>`,
    `            <parent-name>[${xmlEscape(table.file)}]</parent-name>`,
    `            <remote-alias>${xmlEscape(remoteName)}</remote-alias>`,
    `            <ordinal>${globalOrdinal}</ordinal>`,
    `            <local-type>${datatype}</local-type>`,
    `            <aggregation>${metadataAggregation(datatype)}</aggregation>`,
    "            <contains-null>true</contains-null>",
  ];
  if (datatype === "string") {
    lines.push("            <collation flag='0' name='LEN_RUS' />");
  }
  lines.push(
    `            <object-id>[${xmlEscape(table.objectId)}]</object-id>`,
    "          </metadata-record>",
  );
  globalOrdinal += 1;
  return lines.join("\n");
}

function directColumnXml(table, column) {
  const [remoteName, datatype, role, type] = column;
  const logicalName = localName(table, remoteName);
  const duplicateSuffix =
    logicalName === remoteName ? "" : ` (${titleCase(table.file)})`;
  let defaultFormat = "";
  if (["gross_margin_pct", "operating_margin_pct"].includes(remoteName)) {
    defaultFormat = "0.0\\%";
  } else if (
    remoteName.endsWith("_revenue_m") ||
    [
      "gross_profit_m",
      "operating_income_m",
      "operating_cash_flow_m",
      "capex_m",
      "free_cash_flow_m",
      "cash_and_short_term_investments_m",
    ].includes(remoteName)
  ) {
    defaultFormat = '$#,##0 "M";-$#,##0 "M"';
  } else if (remoteName === "energy_storage_deployed_gwh") {
    defaultFormat = '0.0 "GWh"';
  } else if (["production_units", "deliveries_units"].includes(remoteName)) {
    defaultFormat = "#,##0";
  }
  const formatAttribute = defaultFormat
    ? ` default-format='${xmlEscape(defaultFormat)}'`
    : "";
  return `      <column caption='${xmlEscape(titleCase(remoteName) + duplicateSuffix)}' datatype='${datatype}'${formatAttribute} name='[${xmlEscape(logicalName)}]' role='${role}' type='${type}' />`;
}

function calculationInternalName(calculation) {
  const readableName = calculation.caption
    .replaceAll(/[^A-Za-z0-9]+/g, "_")
    .replaceAll(/^_+|_+$/g, "");
  return `Calculation_${readableName}_${hash32(calculation.caption).slice(0, 8)}`;
}

function calculationXml(calculation) {
  const internalName = calculationInternalName(calculation);
  const role = calculation.role ?? "measure";
  const type = calculation.type ?? (role === "measure" ? "quantitative" : "nominal");
  let defaultFormat = "";
  if ([
    "Production-Delivery Gap %",
    "Delivery Conversion Ratio",
    "Delivery Growth QoQ",
    "Delivery Growth YoY",
    "Geographic Revenue Share",
    "FCF Margin",
    "Energy Deployment Growth QoQ",
    "Latest Delivery Growth YoY",
    "Latest Delivery Growth QoQ",
    "Latest FCF Margin",
  ].includes(calculation.caption)) {
    defaultFormat = "0.0%";
  } else if (
    ["Total Production", "Total Deliveries", "Production-Delivery Gap"].includes(
      calculation.caption,
    )
  ) {
    defaultFormat = "#,##0";
  } else if (
    ["Gross Margin Change in bps", "Operating Margin Change in bps"].includes(
      calculation.caption,
    )
  ) {
    defaultFormat = '#,##0 "bps"';
  } else if (
    [
      "Automotive Revenue per Delivery Proxy",
      "Latest Automotive Revenue per Delivery Proxy",
    ].includes(calculation.caption)
  ) {
    defaultFormat = "$#,##0";
  }
  const formatAttribute = defaultFormat
    ? ` default-format='${xmlEscape(defaultFormat)}'`
    : "";
  return [
    `      <column caption='${xmlEscape(calculation.caption)}' datatype='${calculation.datatype}'${formatAttribute} name='[${internalName}]' role='${role}' type='${type}'>`,
    `        <calculation class='tableau' formula='${xmlEscape(calculation.formula)}' />`,
    "      </column>",
  ].join("\n");
}

function objectXml(table) {
  return [
    `          <object caption='${xmlEscape(table.file)}' id='${xmlEscape(table.objectId)}'>`,
    "            <properties context=''>",
    relationXml(table, 7),
    "            </properties>",
    "            <properties context='extract'>",
    `              <relation name='${xmlEscape(table.objectId)}' table='[Extract].[${xmlEscape(table.objectId)}]' type='table' />`,
    "            </properties>",
    "          </object>",
  ].join("\n");
}

function relationshipXml([leftTableName, leftColumn, rightTableName, rightColumn]) {
  const leftTable = tables.find((table) => table.name === leftTableName);
  const rightTable = tables.find((table) => table.name === rightTableName);
  return [
    "          <relationship>",
    "            <expression op='='>",
    `              <expression op='[${xmlEscape(localName(leftTable, leftColumn))}]' />`,
    `              <expression op='[${xmlEscape(localName(rightTable, rightColumn))}]' />`,
    "            </expression>",
    `            <first-end-point object-id='${xmlEscape(leftTable.objectId)}' />`,
    `            <second-end-point object-id='${xmlEscape(rightTable.objectId)}' />`,
    "          </relationship>",
  ].join("\n");
}

function extractMetadataColumnXml(table, column, ordinal) {
  const [remoteName, datatype] = column;
  const logicalName = localName(table, remoteName);
  const lines = [
    "            <metadata-record class='column'>",
    `              <remote-name>${xmlEscape(remoteName)}</remote-name>`,
    `              <remote-type>${metadataRemoteType(datatype)}</remote-type>`,
    `              <local-name>[${xmlEscape(logicalName)}]</local-name>`,
    `              <parent-name>[${xmlEscape(table.objectId)}]</parent-name>`,
    `              <remote-alias>${xmlEscape(remoteName)}</remote-alias>`,
    `              <ordinal>${ordinal}</ordinal>`,
    `              <family>${xmlEscape(table.file)}</family>`,
    `              <local-type>${datatype}</local-type>`,
    `              <aggregation>${metadataAggregation(datatype)}</aggregation>`,
    "              <contains-null>true</contains-null>",
  ];
  if (datatype === "string") {
    lines.push("              <collation flag='0' name='LEN_RUS' />");
  }
  lines.push(
    `              <object-id>[${xmlEscape(table.objectId)}]</object-id>`,
    "            </metadata-record>",
  );
  return lines.join("\n");
}

function extractXml() {
  const hyperPath = hyperFileName;
  let ordinal = 0;
  const metadata = tables.flatMap((table) =>
    table.columns.map((column) => {
      const record = extractMetadataColumnXml(table, column, ordinal);
      ordinal += 1;
      return record;
    }),
  );
  return [
    "      <extract count='-1' enabled='true' object-id='' units='records'>",
    `        <connection access_mode='readonly' author-locale='en_US' class='hyper' dbname='${xmlEscape(hyperPath)}' default-settings='hyper' schema='Extract' sslmode='' tablename='Extract' username='tableau_internal_user'>`,
    "          <relation type='collection'>",
    ...tables.map(
      (table) =>
        `            <relation name='${xmlEscape(table.objectId)}' table='[Extract].[${xmlEscape(table.objectId)}]' type='table' />`,
    ),
    "          </relation>",
    "          <cols>",
    ...tables.flatMap((table) =>
      table.columns.map(
        ([column]) =>
          `            <map key='[${xmlEscape(localName(table, column))}]' value='[${xmlEscape(table.objectId)}].[${xmlEscape(column)}]' />`,
      ),
    ),
    "          </cols>",
    "          <metadata-records>",
    ...metadata,
    "          </metadata-records>",
    "        </connection>",
    "      </extract>",
  ].join("\n");
}

const allSheetNames = [
  ...new Set(
    pages.flatMap((page) => [
      ...page.sheets.map(([name]) => name),
      ...(page.latestQuarterContext ? ["Shared - Latest Quarter Label"] : []),
    ]),
  ),
];
const worksheetSpecByName = new Map(
  worksheetSpecs.map((specification) => [specification.name, specification]),
);

function fieldMetadata(fieldName) {
  const calculation = calculations.find((candidate) => candidate.caption === fieldName);
  if (calculation) {
    return {
      fieldName,
      internalName: calculationInternalName(calculation),
      caption: calculation.caption,
      datatype: calculation.datatype,
      role: calculation.role ?? "measure",
      type:
        calculation.type ??
        ((calculation.role ?? "measure") === "measure" ? "quantitative" : "nominal"),
      calculation,
    };
  }
  for (const table of tables) {
    const column = table.columns.find(
      ([remoteName]) =>
        remoteName === fieldName || localName(table, remoteName) === fieldName,
    );
    if (column) {
      const [remoteName, datatype, role, type] = column;
      return {
        fieldName,
        internalName: localName(table, remoteName),
        caption: titleCase(remoteName),
        datatype,
        role,
        type,
      };
    }
  }
  throw new Error(`Unknown worksheet field: ${fieldName}`);
}

function dependencyColumnXml(metadata) {
  if (metadata.calculation) {
    return [
      `            <column caption='${xmlEscape(metadata.caption)}' datatype='${metadata.datatype}' name='[${xmlEscape(metadata.internalName)}]' role='${metadata.role}' type='${metadata.type}'>`,
      `              <calculation class='tableau' formula='${xmlEscape(metadata.calculation.formula)}' />`,
      "            </column>",
    ].join("\n");
  }
  return `            <column caption='${xmlEscape(metadata.caption)}' datatype='${metadata.datatype}' name='[${xmlEscape(metadata.internalName)}]' role='${metadata.role}' type='${metadata.type}' />`;
}

function fieldInstance(metadata, aggregation = undefined) {
  const isAggregateCalculation =
    metadata.calculation &&
    (metadata.calculation.aggregate ??
      /\b(?:SUM|AVG|MIN|MAX|ATTR|COUNT|COUNTD|LOOKUP|WINDOW_[A-Z_]*)\s*\(/i.test(
        metadata.calculation.formula,
      ));
  if (isAggregateCalculation) {
    return {
      name: `usr:${metadata.internalName}:${metadata.role === "dimension" ? "nk" : "qk"}`,
      derivation: "User",
      type: metadata.type,
    };
  }
  if (aggregation === "Attribute") {
    return {
      name: `attr:${metadata.internalName}:${metadata.role === "dimension" ? "nk" : "qk"}`,
      derivation: "Attribute",
      type: metadata.type,
    };
  }
  if (metadata.role === "dimension") {
    return {
      name: `none:${metadata.internalName}:nk`,
      derivation: "None",
      type: "nominal",
    };
  }
  const derivation =
    aggregation ??
    (metadata.fieldName.includes("margin_pct") ? "Avg" : "Sum");
  return {
    name: `${derivation.toLowerCase()}:${metadata.internalName}:qk`,
    derivation,
    type: "quantitative",
  };
}

function xInstance(metadata) {
  if (metadata.datatype === "date") {
    return {
      name: `tqr:${metadata.internalName}:qk`,
      derivation: "Quarter-Trunc",
      type: "quantitative",
    };
  }
  return fieldInstance(metadata);
}

function worksheetXml(name) {
  const specification = worksheetSpecByName.get(name);
  if (!specification) {
    throw new Error(`Missing worksheet specification for ${name}`);
  }

  const requestedFields = [
    specification.x,
    specification.measure,
    ...(specification.measures ?? []),
    specification.color,
    ...(specification.tooltipFields ?? []),
    ...(specification.filterQuarter ? ["quarter_label"] : []),
    ...(specification.filterLatest ? ["Latest Complete Quarter"] : []),
  ].filter(Boolean);
  const metadataByField = new Map(
    [...new Set(requestedFields)].map((fieldName) => [
      fieldName,
      fieldMetadata(fieldName),
    ]),
  );
  const instances = [];
  if (specification.x) {
    const metadata = metadataByField.get(specification.x);
    instances.push({ field: specification.x, ...xInstance(metadata) });
  }
  if (specification.measure) {
    const metadata = metadataByField.get(specification.measure);
    instances.push({
      field: specification.measure,
      ...fieldInstance(metadata, specification.aggregation),
    });
  }
  for (const [index, measure] of (specification.measures ?? []).entries()) {
    const metadata = metadataByField.get(measure);
    instances.push({
      field: measure,
      ...fieldInstance(metadata, specification.aggregations?.[index]),
    });
  }
  if (specification.color) {
    const metadata = metadataByField.get(specification.color);
    instances.push({ field: specification.color, ...fieldInstance(metadata) });
  }
  if (specification.filterQuarter) {
    const metadata = metadataByField.get("quarter_label");
    instances.push({ field: "quarter_label", ...fieldInstance(metadata) });
  }
  if (specification.filterLatest) {
    const metadata = metadataByField.get("Latest Complete Quarter");
    instances.push({
      field: "Latest Complete Quarter",
      ...fieldInstance(metadata),
    });
  }
  for (const tooltipField of specification.tooltipFields ?? []) {
    const metadata = metadataByField.get(tooltipField);
    instances.push({
      field: tooltipField,
      ...fieldInstance(
        metadata,
        !metadata.calculation && metadata.role === "dimension"
          ? "Attribute"
          : undefined,
      ),
    });
  }

  const uniqueInstances = [
    ...new Map(instances.map((instance) => [instance.name, instance])).values(),
  ];
  const instanceByField = new Map(instances.map((instance) => [instance.field, instance]));
  const qualified = (fieldName) =>
    `[${datasourceName}].[${instanceByField.get(fieldName).name}]`;
  const dependencies = [
    ...[...metadataByField.values()].map(dependencyColumnXml),
    ...uniqueInstances.map((instance) => {
      const metadata = metadataByField.get(instance.field);
      return `            <column-instance column='[${xmlEscape(metadata.internalName)}]' derivation='${instance.derivation}' name='[${xmlEscape(instance.name)}]' pivot='key' type='${instance.type}' />`;
    }),
  ];

  const filterXml = specification.filterQuarter
    ? [
        `          <filter class='categorical' column='${qualified("quarter_label")}'>`,
        `            <groupfilter function='member' level='[${xmlEscape(instanceByField.get("quarter_label").name)}]' member='&quot;${xmlEscape(specification.filterQuarter)}&quot;' />`,
        "          </filter>",
      ]
    : specification.filterLatest
      ? [
          `          <filter class='categorical' column='${qualified("Latest Complete Quarter")}'>`,
          `            <groupfilter function='member' level='[${xmlEscape(instanceByField.get("Latest Complete Quarter").name)}]' member='true' />`,
          "          </filter>",
        ]
      : [];

  let panes = [];
  let rows = "";
  let cols = specification.x ? qualified(specification.x) : "";
  if (specification.type === "text") {
    panes = [
      [
        "          <pane selection-relaxation-option='selection-relaxation-allow'>",
        "            <view><breakdown value='auto' /></view>",
        "            <mark class='Text' />",
        "            <encodings>",
        `              <text column='${qualified(specification.measure)}' />`,
        `              <tooltip column='${qualified(specification.measure)}' />`,
        "            </encodings>",
        `            <style><style-rule element='mark'><format attr='font-size' value='${specification.markFontSize ?? 24}' /><format attr='font-weight' value='${xmlEscape(specification.markFontWeight ?? "bold")}' /><format attr='mark-labels-show' value='true' /></style-rule></style>`,
        "          </pane>",
      ].join("\n"),
    ];
    rows = qualified(specification.measure);
  } else if (specification.type === "line" || specification.type === "stacked") {
    const colorEncoding = specification.color
      ? [
          "            <encodings>",
          `              <color column='${qualified(specification.color)}' />`,
          ...(specification.tooltipFields ?? []).map(
            (field) => `              <tooltip column='${qualified(field)}' />`,
          ),
          "            </encodings>",
        ].join("\n")
      : "";
    panes = [
      [
        "          <pane selection-relaxation-option='selection-relaxation-allow'>",
        "            <view><breakdown value='auto' /></view>",
        `            <mark class='${specification.type === "line" ? "Line" : "Bar"}' />`,
        colorEncoding,
        "          </pane>",
      ].filter(Boolean).join("\n"),
    ];
    rows = qualified(specification.measure);
  } else if (specification.type === "combo") {
    const measureNamesColor = `[${datasourceName}].[:Measure Names]`;
    const comboTooltipEncodings = (specification.tooltipFields ?? [])
      .map((field) => `<tooltip column='${qualified(field)}' />`)
      .join("");
    panes = [
      [
        "          <pane selection-relaxation-option='selection-relaxation-allow'>",
        "            <view><breakdown value='auto' /></view>",
        "            <mark class='Automatic' />",
        `            <encodings><color column='${measureNamesColor}' />${comboTooltipEncodings}</encodings>`,
        "          </pane>",
      ].join("\n"),
      ...(specification.measures ?? []).map((measure, index) =>
        [
          `          <pane id='${index + 1}' selection-relaxation-option='selection-relaxation-allow' y-axis-name='${qualified(measure)}'>`,
          "            <view><breakdown value='auto' /></view>",
          `            <mark class='${specification.marks?.[index] ?? "Line"}' />`,
          `            <encodings><color column='${measureNamesColor}' />${comboTooltipEncodings}</encodings>`,
          "          </pane>",
        ].join("\n"),
      ),
    ];
    rows = `(${(specification.measures ?? []).map(qualified).join(" + ")})`;
  }

  return [
    `    <worksheet name='${xmlEscape(name)}'>`,
    "      <table>",
    "        <view>",
    "          <datasources>",
    `            <datasource caption='Tesla Executive Data Model' name='${datasourceName}' />`,
    "          </datasources>",
    `          <datasource-dependencies datasource='${datasourceName}'>`,
    ...dependencies,
    "          </datasource-dependencies>",
    ...filterXml,
    "          <aggregation value='true' />",
    "        </view>",
    "        <style>",
    "          <style-rule element='worksheet'>",
    "            <format attr='font-family' value='Arial' />",
    "            <format attr='font-size' value='11' />",
    "            <format attr='background-color' value='#FFFFFF' />",
    "          </style-rule>",
    "          <style-rule element='axis'>",
    "            <format attr='font-family' value='Arial' />",
    "            <format attr='font-size' value='10' />",
    "            <format attr='line-visibility' value='off' />",
    "          </style-rule>",
    "          <style-rule element='label'>",
    "            <format attr='font-family' value='Arial' />",
    "            <format attr='font-size' value='10' />",
    "          </style-rule>",
    "        </style>",
    "        <panes>",
    ...panes,
    "        </panes>",
    `        <rows>${rows}</rows>`,
    `        <cols>${cols}</cols>`,
    "      </table>",
    `      <simple-id uuid='${uuidFromSeed(`worksheet:${name}`)}' />`,
    "    </worksheet>",
  ].join("\n");
}

let nextZoneId = 1;
function zoneStyle(neutral = false) {
  return [
    "          <zone-style>",
    `            <format attr='background-color' value='${neutral ? "#f4f4f4" : "#ffffff"}' />`,
    "            <format attr='border-color' value='#d0d1d2' />",
    "            <format attr='border-style' value='none' />",
    "            <format attr='border-width' value='0' />",
    "            <format attr='margin' value='8' />",
    "          </zone-style>",
  ].join("\n");
}

function textZoneXml(
  {
    title = "",
    text,
    x,
    y,
    w,
    h,
    subtle = false,
    titleSize = 10,
    textSize = 10,
  },
  id,
) {
  return [
    `        <zone h='${h}' id='${id}' type-v2='text' w='${w}' x='${x}' y='${y}'>`,
    "          <formatted-text>",
    ...(title
      ? [
          `            <run bold='true' fontcolor='#171A20' fontname='Arial' fontsize='${titleSize}'>${xmlEscape(title)}&#10;</run>`,
        ]
      : []),
    `            <run fontcolor='${subtle ? "#5C5E62" : "#171A20"}' fontname='Arial' fontsize='${textSize}'>${xmlEscape(text)}</run>`,
    "          </formatted-text>",
    "          <zone-style>",
    `            <format attr='background-color' value='${subtle ? "#F4F4F4" : "#FFFFFF"}' />`,
    "            <format attr='border-color' value='#D0D1D2' />",
    "            <format attr='border-style' value='none' />",
    "            <format attr='border-width' value='0' />",
    "            <format attr='margin' value='8' />",
    "          </zone-style>",
    "        </zone>",
  ].join("\n");
}

function sheetTitleZoneXml(specification, x, y, w, h, neutral, id) {
  const isKpi = specification.type === "text";
  return [
    `        <zone h='${h}' id='${id}' type-v2='text' w='${w}' x='${x}' y='${y}'>`,
    "          <formatted-text>",
    `            <run bold='true' fontcolor='${isKpi ? "#5C5E62" : "#171A20"}' fontname='Arial' fontsize='${isKpi ? 8 : 12}'>${xmlEscape(specification.displayTitle ?? specification.name)}</run>`,
    ...(specification.displaySubtitle
      ? [
          `            <run fontcolor='#5C5E62' fontname='Arial' fontsize='${isKpi ? 7 : 9}'>&#10;${xmlEscape(specification.displaySubtitle)}</run>`,
        ]
      : []),
    "          </formatted-text>",
    "          <zone-style>",
    `            <format attr='background-color' value='${neutral ? "#F4F4F4" : "#FFFFFF"}' />`,
    "            <format attr='border-color' value='#D0D1D2' />",
    "            <format attr='border-style' value='none' />",
    "            <format attr='border-width' value='0' />",
    `            <format attr='margin' value='${isKpi ? 6 : 8}' />`,
    "          </zone-style>",
    "        </zone>",
  ].join("\n");
}

function dashboardXml(page) {
  const rootId = nextZoneId++;
  const titleId = nextZoneId++;
  const sheetZones = page.sheets
    .map(([name, x, y, width, height, neutral = false], index) => {
      const specification = worksheetSpecByName.get(name);
      const titleHeight = specification.type === "text" ? 4300 : 5600;
      const titleZoneId = nextZoneId++;
      const id = nextZoneId++;
      if (index === 0) {
        page.activeZoneId = id;
      }
      return [
        sheetTitleZoneXml(
          specification,
          x,
          y,
          width,
          titleHeight,
          neutral,
          titleZoneId,
        ),
        `        <zone friendly-name='${xmlEscape(name)}' h='${height - titleHeight}' id='${id}' name='${xmlEscape(name)}' show-title='false' w='${width}' x='${x}' y='${y + titleHeight}'>`,
        zoneStyle(neutral),
        "        </zone>",
      ].join("\n");
    })
    .join("\n");
  const textZones = (page.textZones ?? [])
    .map((textZone) => textZoneXml(textZone, nextZoneId++))
    .join("\n");
  const latestQuarterContextZones = page.latestQuarterContext
    ? (() => {
        const { x, y, w, h } = page.latestQuarterContext;
        const labelHeight = 3000;
        const labelId = nextZoneId++;
        const sheetId = nextZoneId++;
        return [
          sheetTitleZoneXml(
            {
              name: "Shared - Latest Quarter Label",
              displayTitle: "LATEST QUARTER",
              type: "text",
            },
            x,
            y,
            w,
            labelHeight,
            false,
            labelId,
          ),
          `        <zone friendly-name='Latest quarter value' h='${h - labelHeight}' id='${sheetId}' name='Shared - Latest Quarter Label' show-title='false' w='${w}' x='${x}' y='${y + labelHeight}'>`,
          zoneStyle(false),
          "        </zone>",
        ].join("\n");
      })()
    : "";
  const titleZone = textZoneXml(
    {
      title: `TESLA  |  ${page.name.toUpperCase()}`,
      text:
        page.name === "Executive Pulse"
          ? "Latest-quarter operating and financial summary"
          : page.name === "Vehicle Operations"
            ? "Production, delivery conversion, model mix and inventory direction"
            : "Revenue, margins, cash generation and geographic mix",
      x: 1000,
      y: 500,
      w: page.filter ? 63000 : 82000,
      h: 8500,
      subtle: false,
      titleSize: 22,
      textSize: 11,
    },
    titleId,
  );
  const filterZone = page.filter
    ? [
        `        <zone h='7500' id='${nextZoneId++}' mode='checkdropdown' name='${xmlEscape(page.filter.sheet)}' param='[${datasourceName}].[none:${xmlEscape(page.filter.field)}:nk]' type-v2='filter' w='21000' x='78000' y='1000'>`,
        "          <zone-style>",
        "            <format attr='background-color' value='#F4F4F4' />",
        "            <format attr='border-color' value='#D0D1D2' />",
        "            <format attr='border-style' value='solid' />",
        "            <format attr='border-width' value='1' />",
        "            <format attr='margin' value='6' />",
        "          </zone-style>",
        "        </zone>",
      ].join("\n")
    : "";
  const footnoteZone = page.footnote
    ? textZoneXml(
        {
          text: page.footnote,
          x: 34000,
          y: 96500,
          w: 65000,
          h: 3000,
          subtle: true,
        },
        nextZoneId++,
      )
    : "";
  const dashboardDatasource = page.filter
    ? (() => {
        const metadata = fieldMetadata(page.filter.field);
        const instance = fieldInstance(metadata);
        return [
          "      <datasources>",
          `        <datasource caption='Tesla Executive Data Model' name='${datasourceName}' />`,
          "      </datasources>",
          `      <datasource-dependencies datasource='${datasourceName}'>`,
          `        <column-instance column='[${xmlEscape(metadata.internalName)}]' derivation='${instance.derivation}' name='[${xmlEscape(instance.name)}]' pivot='key' type='${instance.type}' />`,
          dependencyColumnXml(metadata)
            .split("\n")
            .map((line) => `        ${line.trimStart()}`)
            .join("\n"),
          "      </datasource-dependencies>",
        ].join("\n");
      })()
    : "";

  return [
    `    <dashboard enable-sort-zone-taborder='true' name='${xmlEscape(page.name)}'>`,
    "      <style />",
    "      <size maxheight='850' maxwidth='1366' minheight='850' minwidth='1366' />",
    dashboardDatasource,
    "      <zones>",
    `        <zone friendly-name='${xmlEscape(page.name)} canvas' h='100000' id='${rootId}' type-v2='layout-basic' w='100000' x='0' y='0'>`,
    titleZone,
    latestQuarterContextZones,
    filterZone,
    sheetZones,
    textZones,
    footnoteZone,
    "          <zone-style>",
    "            <format attr='background-color' value='#ffffff' />",
    "            <format attr='border-color' value='#ffffff' />",
    "            <format attr='border-style' value='none' />",
    "            <format attr='border-width' value='0' />",
    "            <format attr='margin' value='8' />",
    "          </zone-style>",
    "        </zone>",
    "      </zones>",
    `      <simple-id uuid='${uuidFromSeed(`dashboard:${page.name}`)}' />`,
    "    </dashboard>",
  ].join("\n");
}

function actionXml(interaction, index) {
  const name = `[Action${index + 1}_${hash32(`action:${interaction.caption}`).toUpperCase()}]`;
  return [
    `    <action caption='${xmlEscape(interaction.caption)}' name='${name}'>`,
    "      <activation auto-clear='true' type='on-select' />",
    `      <source dashboard='${xmlEscape(interaction.dashboard)}' type='sheet' worksheet='${xmlEscape(interaction.source)}' />`,
    "      <command command='tsc:tsl-filter'>",
    `        <param name='exclude' value='${xmlEscape(interaction.source)}' />`,
    "        <param name='special-fields' value='all' />",
    `        <param name='target' value='${xmlEscape(interaction.dashboard)}' />`,
    "      </command>",
    "    </action>",
  ].join("\n");
}

function worksheetWindowXml(name) {
  return [
    `    <window class='worksheet' hidden='true' name='${xmlEscape(name)}'>`,
    "      <cards>",
    "        <edge name='left'>",
    "          <strip size='160'>",
    "            <card type='pages' />",
    "            <card type='filters' />",
    "            <card type='marks' />",
    "          </strip>",
    "        </edge>",
    "        <edge name='top'>",
    "          <strip size='2147483647'>",
    "            <card type='columns' />",
    "          </strip>",
    "          <strip size='2147483647'>",
    "            <card type='rows' />",
    "          </strip>",
    "          <strip size='31'>",
    "            <card type='title' />",
    "          </strip>",
    "        </edge>",
    "      </cards>",
    `      <simple-id uuid='${uuidFromSeed(`worksheet-window:${name}`)}' />`,
    "    </window>",
  ].join("\n");
}

function dashboardWindowXml(page, index) {
  const viewpointNames = [
    ...page.sheets.map(([name]) => name),
    ...(page.latestQuarterContext ? ["Shared - Latest Quarter Label"] : []),
  ];
  return [
    `    <window class='dashboard'${index === 0 ? " maximized='true'" : ""} name='${xmlEscape(page.name)}'>`,
    "      <viewpoints>",
    ...viewpointNames.map(
      (name) =>
        `        <viewpoint name='${xmlEscape(name)}'><zoom type='entire-view' /></viewpoint>`,
    ),
    "      </viewpoints>",
    `      <active id='${page.activeZoneId}' />`,
    `      <simple-id uuid='${uuidFromSeed(`dashboard-window:${page.name}`)}' />`,
    "    </window>",
  ].join("\n");
}

globalOrdinal = 0;
const metadataRecords = tables
  .flatMap((table) => [
    capabilityXml(table),
    ...table.columns.map((column) => metadataColumnXml(table, column)),
  ])
  .join("\n");

const workbook = [
  "<?xml version='1.0' encoding='utf-8' ?>",
  "",
  "<workbook original-version='18.1' source-build='2025.1.10 (20251.25.1121.1650)' source-platform='win' version='18.1' xmlns:user='http://www.tableausoftware.com/xml/user'>",
  "  <document-format-change-manifest>",
  "    <AccessibleZoneTabOrder />",
  "    <AnimationOnByDefault />",
  "    <AutoCreateAndUpdateDSDPhoneLayouts />",
  "    <MarkAnimation />",
  "    <ObjectModelEncapsulateLegacy />",
  "    <ObjectModelExtractV2 />",
  "    <ObjectModelTableType />",
  "    <SchemaViewerObjectModel />",
  "    <SetMembershipControl />",
  "    <SheetIdentifierTracking />",
  "    <WindowsPersistSimpleIdentifiers />",
  "    <ZoneFriendlyName />",
  "  </document-format-change-manifest>",
  "  <preferences>",
  "    <preference name='ui.encoding.shelf.height' value='24' />",
  "    <preference name='ui.shelf.height' value='26' />",
  "  </preferences>",
  "  <datasources>",
  `    <datasource caption='Tesla Executive Data Model' inline='true' name='${datasourceName}' version='18.1'>`,
  "      <connection class='federated'>",
  "        <named-connections>",
  `          <named-connection caption='Tesla CSV Data' name='${connectionName}'>`,
  "            <connection class='textscan' directory='../data' filename='dim_period.csv' password='' server='' />",
  "          </named-connection>",
  "        </named-connections>",
  "        <relation type='collection'>",
  ...tables.map((table) => relationXml(table, 5)),
  "        </relation>",
  "        <cols>",
  ...tables.flatMap((table) =>
    table.columns.map(
      ([column]) =>
        `          <map key='[${xmlEscape(localName(table, column))}]' value='[${xmlEscape(table.file)}].[${xmlEscape(column)}]' />`,
    ),
  ),
  "        </cols>",
  "        <metadata-records>",
  metadataRecords,
  "        </metadata-records>",
  "      </connection>",
  "      <aliases enabled='yes' />",
  ...tables.map(
    (table) =>
      `      <column caption='${xmlEscape(table.file)}' datatype='table' name='[__tableau_internal_object_id__].[${xmlEscape(table.objectId)}]' role='measure' type='quantitative' />`,
  ),
  ...tables.flatMap((table) => table.columns.map((column) => directColumnXml(table, column))),
  ...calculations.map(calculationXml),
  extractXml(),
  "      <layout dim-ordering='alphabetic' measure-ordering='alphabetic' show-structure='true' />",
  "      <object-graph>",
  "        <objects>",
  ...tables.map(objectXml),
  "        </objects>",
  "        <relationships>",
  ...relationships.map(relationshipXml),
  "        </relationships>",
  "      </object-graph>",
  "    </datasource>",
  "  </datasources>",
  "  <actions>",
  ...interactions.map(actionXml),
  "  </actions>",
  "  <worksheets>",
  ...allSheetNames.map(worksheetXml),
  "  </worksheets>",
  "  <dashboards>",
  ...pages.map(dashboardXml),
  "  </dashboards>",
  "  <windows source-height='30'>",
  ...allSheetNames.map(worksheetWindowXml),
  ...pages.map(dashboardWindowXml),
  "  </windows>",
  "  <thumbnails />",
  "</workbook>",
  "",
].join("\n");

await fs.writeFile(outputPath, workbook, "utf8");
console.log(`Wrote ${path.relative(process.cwd(), outputPath)}`);
console.log(
  `Visual workbook: ${tables.length} logical tables, ${relationships.length} relationships, ${calculations.length} calculated fields, ${allSheetNames.length} populated worksheets, ${pages.length} dashboards, embedded Hyper extract reference`,
);

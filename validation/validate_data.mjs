import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const dataDir = path.join(repoRoot, "data");
const dictionaryAddendumPath = path.join(
  repoRoot,
  "docs",
  "data_dictionary_addendum.json",
);
const sourceHashLockPath = path.join(scriptDir, "source_csv_hashes.lock.json");

function parseCsv(text, fileName) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (inQuotes) {
    throw new Error(`${fileName}: unterminated quoted field`);
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }

  while (rows.length > 0 && rows.at(-1).every((value) => value === "")) {
    rows.pop();
  }

  if (rows.length === 0) {
    throw new Error(`${fileName}: empty CSV`);
  }

  const headers = rows[0].map((value, index) =>
    index === 0 ? value.replace(/^\uFEFF/, "") : value,
  );
  const widthErrors = [];
  const records = rows.slice(1).map((values, index) => {
    if (values.length !== headers.length) {
      widthErrors.push({
        row: index + 2,
        expected: headers.length,
        actual: values.length,
      });
    }
    return Object.fromEntries(headers.map((header, column) => [header, values[column] ?? ""]));
  });

  return { headers, records, widthErrors };
}

const configs = {
  dim_period: {
    file: "dim_period.csv",
    key: ["quarter_id"],
    columns: [
      "quarter_id",
      "quarter_label",
      "year",
      "quarter_num",
      "period_start",
      "period_end",
      "sort_key",
    ],
    required: [
      "quarter_id",
      "quarter_label",
      "year",
      "quarter_num",
      "period_start",
      "period_end",
      "sort_key",
    ],
  },
  dim_model_group: {
    file: "dim_model_group.csv",
    key: ["model_group_id"],
    columns: ["model_group_id", "model_group_name"],
    required: ["model_group_id", "model_group_name"],
  },
  dim_geography: {
    file: "dim_geography.csv",
    key: ["geography_id"],
    columns: ["geography_id", "geography_name"],
    required: ["geography_id", "geography_name"],
  },
  fact_quarterly_company: {
    file: "fact_quarterly_company.csv",
    key: ["quarter_id"],
    columns: [
      "quarter_id",
      "automotive_revenue_m",
      "total_revenue_m",
      "energy_revenue_m",
      "services_other_revenue_m",
      "gross_profit_m",
      "gross_margin_pct",
      "operating_income_m",
      "operating_margin_pct",
      "operating_cash_flow_m",
      "capex_m",
      "free_cash_flow_m",
      "cash_and_short_term_investments_m",
      "energy_storage_deployed_gwh",
      "source_financial_id",
      "source_operations_id",
    ],
    required: [
      "quarter_id",
      "automotive_revenue_m",
      "total_revenue_m",
      "energy_revenue_m",
      "services_other_revenue_m",
      "gross_profit_m",
      "gross_margin_pct",
      "operating_income_m",
      "operating_margin_pct",
      "operating_cash_flow_m",
      "capex_m",
      "free_cash_flow_m",
      "cash_and_short_term_investments_m",
      "energy_storage_deployed_gwh",
      "source_financial_id",
      "source_operations_id",
    ],
  },
  fact_vehicle_operations: {
    file: "fact_vehicle_operations.csv",
    key: ["quarter_id", "model_group_id"],
    columns: [
      "quarter_id",
      "model_group_id",
      "production_units",
      "deliveries_units",
      "lease_accounting_pct",
      "source_id",
    ],
    required: [
      "quarter_id",
      "model_group_id",
      "production_units",
      "deliveries_units",
      "lease_accounting_pct",
      "source_id",
    ],
  },
  fact_geographic_revenue: {
    file: "fact_geographic_revenue.csv",
    key: ["quarter_id", "geography_id"],
    columns: [
      "quarter_id",
      "geography_id",
      "revenue_m",
      "derived_flag",
      "derivation_note",
      "source_id",
    ],
    required: ["quarter_id", "geography_id", "revenue_m", "derived_flag", "source_id"],
  },
  source_registry: {
    file: "source_registry.csv",
    key: ["source_id"],
    columns: [
      "source_id",
      "dataset",
      "period_or_scope",
      "source_type",
      "source_name",
      "source_url",
      "notes",
    ],
    required: [
      "source_id",
      "dataset",
      "period_or_scope",
      "source_type",
      "source_name",
      "source_url",
    ],
  },
  data_dictionary: {
    file: "data_dictionary.csv",
    key: ["table_name", "column_name"],
    columns: [
      "table_name",
      "column_name",
      "data_type",
      "grain",
      "definition",
      "unit_or_format",
      "source_or_derivation",
    ],
    required: [
      "table_name",
      "column_name",
      "data_type",
      "grain",
      "definition",
      "unit_or_format",
      "source_or_derivation",
    ],
  },
};

const tables = {};
for (const [name, config] of Object.entries(configs)) {
  const text = await fs.readFile(path.join(dataDir, config.file), "utf8");
  tables[name] = parseCsv(text, config.file);
}

const dictionaryAddendumDocument = JSON.parse(
  await fs.readFile(dictionaryAddendumPath, "utf8"),
);
const dictionaryAddendum = dictionaryAddendumDocument.fields ?? [];
const sourceHashLock = JSON.parse(await fs.readFile(sourceHashLockPath, "utf8"));

const checks = [];
function addCheck(id, category, status, details) {
  checks.push({ id, category, status, details });
}

const hashProblems = [];
for (const [fileName, expectedHash] of Object.entries(sourceHashLock.files)) {
  const bytes = await fs.readFile(path.join(dataDir, fileName));
  const actualHash = crypto.createHash("sha256").update(bytes).digest("hex").toUpperCase();
  if (actualHash !== expectedHash.toUpperCase()) {
    hashProblems.push(`${fileName}: expected ${expectedHash}, found ${actualHash}`);
  }
}
addCheck(
  "source_csv.integrity_lock",
  "Source integrity",
  hashProblems.length === 0 ? "PASS" : "FAIL",
  hashProblems.length === 0
    ? "all 8 authoritative source CSVs match the approved SHA-256 lock"
    : hashProblems.join("; "),
);

for (const [name, config] of Object.entries(configs)) {
  const table = tables[name];
  const missingColumns = config.columns.filter((column) => !table.headers.includes(column));
  const extraColumns = table.headers.filter((column) => !config.columns.includes(column));
  addCheck(
    `${name}.schema`,
    "Schema",
    missingColumns.length === 0 && extraColumns.length === 0 ? "PASS" : "FAIL",
    missingColumns.length === 0 && extraColumns.length === 0
      ? `${config.file}: expected ${config.columns.length} columns found`
      : `missing=[${missingColumns.join(", ")}]; extra=[${extraColumns.join(", ")}]`,
  );

  addCheck(
    `${name}.row_width`,
    "Schema",
    table.widthErrors.length === 0 ? "PASS" : "FAIL",
    table.widthErrors.length === 0
      ? `${table.records.length} data rows have consistent width`
      : JSON.stringify(table.widthErrors),
  );

  const missingRequired = [];
  table.records.forEach((record, index) => {
    config.required.forEach((column) => {
      if ((record[column] ?? "").trim() === "") {
        missingRequired.push(`row ${index + 2}:${column}`);
      }
    });
  });
  addCheck(
    `${name}.required_values`,
    "Completeness",
    missingRequired.length === 0 ? "PASS" : "FAIL",
    missingRequired.length === 0 ? "no missing required values" : missingRequired.join("; "),
  );

  const seen = new Map();
  const duplicates = [];
  table.records.forEach((record, index) => {
    const key = config.key.map((column) => record[column]).join(" | ");
    if (seen.has(key)) {
      duplicates.push(`${key} (rows ${seen.get(key)} and ${index + 2})`);
    } else {
      seen.set(key, index + 2);
    }
  });
  addCheck(
    `${name}.unique_key`,
    "Keys",
    duplicates.length === 0 ? "PASS" : "FAIL",
    duplicates.length === 0 ? `unique key: ${config.key.join(" + ")}` : duplicates.join("; "),
  );
}

function numberValue(record, column, tableName, rowIndex, problems) {
  const value = Number(record[column]);
  if (!Number.isFinite(value)) {
    problems.push(`${tableName} row ${rowIndex + 2}:${column}="${record[column]}"`);
  }
  return value;
}

const numericProblems = [];
const companyNumericColumns = [
  "automotive_revenue_m",
  "total_revenue_m",
  "energy_revenue_m",
  "services_other_revenue_m",
  "gross_profit_m",
  "gross_margin_pct",
  "operating_income_m",
  "operating_margin_pct",
  "operating_cash_flow_m",
  "capex_m",
  "free_cash_flow_m",
  "cash_and_short_term_investments_m",
  "energy_storage_deployed_gwh",
];
tables.fact_quarterly_company.records.forEach((record, rowIndex) => {
  companyNumericColumns.forEach((column) =>
    numberValue(record, column, "fact_quarterly_company", rowIndex, numericProblems),
  );
});
tables.fact_vehicle_operations.records.forEach((record, rowIndex) => {
  ["production_units", "deliveries_units", "lease_accounting_pct"].forEach((column) =>
    numberValue(record, column, "fact_vehicle_operations", rowIndex, numericProblems),
  );
});
tables.fact_geographic_revenue.records.forEach((record, rowIndex) => {
  numberValue(record, "revenue_m", "fact_geographic_revenue", rowIndex, numericProblems);
});
tables.dim_period.records.forEach((record, rowIndex) => {
  ["year", "quarter_num", "sort_key"].forEach((column) =>
    numberValue(record, column, "dim_period", rowIndex, numericProblems),
  );
});
addCheck(
  "all.numeric_types",
  "Types",
  numericProblems.length === 0 ? "PASS" : "FAIL",
  numericProblems.length === 0 ? "all configured numeric fields parse as finite numbers" : numericProblems.join("; "),
);

const periodKeys = new Set(tables.dim_period.records.map((record) => record.quarter_id));
const modelKeys = new Set(tables.dim_model_group.records.map((record) => record.model_group_id));
const geographyKeys = new Set(tables.dim_geography.records.map((record) => record.geography_id));

const orphanProblems = [];
for (const tableName of [
  "fact_quarterly_company",
  "fact_vehicle_operations",
  "fact_geographic_revenue",
]) {
  tables[tableName].records.forEach((record, index) => {
    if (!periodKeys.has(record.quarter_id)) {
      orphanProblems.push(`${tableName} row ${index + 2}: quarter_id=${record.quarter_id}`);
    }
  });
}
tables.fact_vehicle_operations.records.forEach((record, index) => {
  if (!modelKeys.has(record.model_group_id)) {
    orphanProblems.push(
      `fact_vehicle_operations row ${index + 2}: model_group_id=${record.model_group_id}`,
    );
  }
});
tables.fact_geographic_revenue.records.forEach((record, index) => {
  if (!geographyKeys.has(record.geography_id)) {
    orphanProblems.push(
      `fact_geographic_revenue row ${index + 2}: geography_id=${record.geography_id}`,
    );
  }
});
addCheck(
  "facts.dimension_foreign_keys",
  "Keys",
  orphanProblems.length === 0 ? "PASS" : "FAIL",
  orphanProblems.length === 0 ? "no orphan period, model-group, or geography keys" : orphanProblems.join("; "),
);

const sourceRegistry = new Map(
  tables.source_registry.records.map((record) => [record.source_id, record]),
);
const sourceProblems = [];
function validateSource(tableName, rowIndex, sourceId, expectedDataset) {
  if (!sourceId) {
    sourceProblems.push(`${tableName} row ${rowIndex + 2}: blank source ID`);
    return;
  }
  const registryRow = sourceRegistry.get(sourceId);
  if (!registryRow) {
    sourceProblems.push(`${tableName} row ${rowIndex + 2}: unknown source ID ${sourceId}`);
  } else if (expectedDataset && registryRow.dataset !== expectedDataset) {
    sourceProblems.push(
      `${tableName} row ${rowIndex + 2}: ${sourceId} registry dataset=${registryRow.dataset}, expected=${expectedDataset}`,
    );
  }
}
tables.fact_quarterly_company.records.forEach((record, index) => {
  validateSource(
    "fact_quarterly_company",
    index,
    record.source_financial_id,
    "fact_quarterly_company",
  );
  validateSource(
    "fact_quarterly_company",
    index,
    record.source_operations_id,
    "fact_vehicle_operations",
  );
});
tables.fact_vehicle_operations.records.forEach((record, index) =>
  validateSource("fact_vehicle_operations", index, record.source_id, "fact_vehicle_operations"),
);
tables.fact_geographic_revenue.records.forEach((record, index) =>
  validateSource("fact_geographic_revenue", index, record.source_id, "fact_geographic_revenue"),
);
addCheck(
  "facts.source_ids",
  "Sources",
  sourceProblems.length === 0 ? "PASS" : "FAIL",
  sourceProblems.length === 0
    ? "all fact source IDs exist in source_registry.csv and match their intended dataset"
    : sourceProblems.join("; "),
);

const completenessProblems = [];
for (const quarterId of periodKeys) {
  const companyRows = tables.fact_quarterly_company.records.filter(
    (record) => record.quarter_id === quarterId,
  );
  const vehicleRows = tables.fact_vehicle_operations.records.filter(
    (record) => record.quarter_id === quarterId,
  );
  const geographyRows = tables.fact_geographic_revenue.records.filter(
    (record) => record.quarter_id === quarterId,
  );
  const foundModels = new Set(vehicleRows.map((record) => record.model_group_id));
  const foundGeographies = new Set(geographyRows.map((record) => record.geography_id));

  if (companyRows.length !== 1) {
    completenessProblems.push(`${quarterId}: company rows=${companyRows.length}, expected=1`);
  }
  if (
    vehicleRows.length !== modelKeys.size ||
    [...modelKeys].some((model) => !foundModels.has(model))
  ) {
    completenessProblems.push(
      `${quarterId}: model groups=[${[...foundModels].join(",")}], expected=[${[...modelKeys].join(",")}]`,
    );
  }
  if (
    geographyRows.length !== geographyKeys.size ||
    [...geographyKeys].some((geography) => !foundGeographies.has(geography))
  ) {
    completenessProblems.push(
      `${quarterId}: geographies=[${[...foundGeographies].join(",")}], expected=[${[...geographyKeys].join(",")}]`,
    );
  }
}
addCheck(
  "facts.grain_completeness",
  "Completeness",
  completenessProblems.length === 0 ? "PASS" : "FAIL",
  completenessProblems.length === 0
    ? "each quarter has 1 company row, 2 model-group rows, and 3 geography rows"
    : completenessProblems.join("; "),
);

const percentProblems = [];
tables.fact_vehicle_operations.records.forEach((record, index) => {
  const value = Number(record.lease_accounting_pct);
  if (value < 0 || value > 100) {
    percentProblems.push(
      `fact_vehicle_operations row ${index + 2}: lease_accounting_pct=${value}`,
    );
  }
});
tables.fact_quarterly_company.records.forEach((record, index) => {
  for (const column of ["gross_margin_pct", "operating_margin_pct"]) {
    const value = Number(record[column]);
    if (value < -100 || value > 100) {
      percentProblems.push(`fact_quarterly_company row ${index + 2}: ${column}=${value}`);
    }
  }
});
addCheck(
  "facts.percentage_bounds",
  "Economic validity",
  percentProblems.length === 0 ? "PASS" : "FAIL",
  percentProblems.length === 0
    ? "lease-accounting shares are 0%-100%; reported margins are within plausible percentage bounds"
    : percentProblems.join("; "),
);

const impossibleNegativeProblems = [];
const nonnegativeCompanyFields = [
  "automotive_revenue_m",
  "total_revenue_m",
  "energy_revenue_m",
  "services_other_revenue_m",
  "capex_m",
  "cash_and_short_term_investments_m",
  "energy_storage_deployed_gwh",
];
tables.fact_quarterly_company.records.forEach((record, index) => {
  nonnegativeCompanyFields.forEach((column) => {
    if (Number(record[column]) < 0) {
      impossibleNegativeProblems.push(
        `fact_quarterly_company row ${index + 2}: ${column}=${record[column]}`,
      );
    }
  });
});
tables.fact_vehicle_operations.records.forEach((record, index) => {
  for (const column of ["production_units", "deliveries_units"]) {
    if (Number(record[column]) < 0) {
      impossibleNegativeProblems.push(
        `fact_vehicle_operations row ${index + 2}: ${column}=${record[column]}`,
      );
    }
  }
});
tables.fact_geographic_revenue.records.forEach((record, index) => {
  if (Number(record.revenue_m) < 0) {
    impossibleNegativeProblems.push(
      `fact_geographic_revenue row ${index + 2}: revenue_m=${record.revenue_m}`,
    );
  }
});
addCheck(
  "facts.impossible_negatives",
  "Economic validity",
  impossibleNegativeProblems.length === 0 ? "PASS" : "FAIL",
  impossibleNegativeProblems.length === 0
    ? "no negative vehicle volumes, revenues, capex spend, cash, or energy deployments"
    : impossibleNegativeProblems.join("; "),
);

const booleanProblems = [];
tables.fact_geographic_revenue.records.forEach((record, index) => {
  if (!["true", "false"].includes(record.derived_flag.toLowerCase())) {
    booleanProblems.push(
      `fact_geographic_revenue row ${index + 2}: derived_flag=${record.derived_flag}`,
    );
  }
  if (
    record.derived_flag.toLowerCase() === "true" &&
    record.derivation_note.trim() === ""
  ) {
    booleanProblems.push(
      `fact_geographic_revenue row ${index + 2}: derived row lacks derivation_note`,
    );
  }
});
addCheck(
  "geography.derived_metadata",
  "Derived values",
  booleanProblems.length === 0 ? "PASS" : "FAIL",
  booleanProblems.length === 0
    ? "derived_flag is valid and every derived geography row has a derivation note"
    : booleanProblems.join("; "),
);

const periodOrder = [...tables.dim_period.records].sort(
  (left, right) => Number(left.sort_key) - Number(right.sort_key),
);
const periodProblems = [];
periodOrder.forEach((record, index) => {
  const expectedQuarterId = `${record.year}Q${record.quarter_num}`;
  const expectedSortKey = Number(record.year) * 100 + Number(record.quarter_num);
  if (record.quarter_id !== expectedQuarterId) {
    periodProblems.push(`${record.quarter_id}: expected ID ${expectedQuarterId}`);
  }
  if (Number(record.sort_key) !== expectedSortKey) {
    periodProblems.push(`${record.quarter_id}: sort_key=${record.sort_key}, expected=${expectedSortKey}`);
  }
  if (index > 0) {
    const prior = periodOrder[index - 1];
    const priorOrdinal = Number(prior.year) * 4 + Number(prior.quarter_num);
    const currentOrdinal = Number(record.year) * 4 + Number(record.quarter_num);
    if (currentOrdinal !== priorOrdinal + 1) {
      periodProblems.push(`${prior.quarter_id} -> ${record.quarter_id}: non-contiguous quarters`);
    }
  }
});
addCheck(
  "dim_period.sequence",
  "Dimensions",
  periodProblems.length === 0 ? "PASS" : "FAIL",
  periodProblems.length === 0
    ? "quarter IDs, sort keys, and Q1 2025-Q2 2026 sequence are consistent"
    : periodProblems.join("; "),
);

const officialVehicleTotals = {
  "2025Q1": {
    production: 362615,
    deliveries: 336681,
    energyGwh: 10.4,
    sourceId: "OPS_2025Q1",
    url: "https://ir.tesla.com/press-release/tesla-first-quarter-2025-production-deliveries-and-deployments",
  },
  "2025Q2": {
    production: 410244,
    deliveries: 384122,
    energyGwh: 9.6,
    sourceId: "OPS_2025Q2",
    url: "https://ir.tesla.com/press-release/tesla-second-quarter-2025-production-deliveries-deployments",
  },
  "2025Q3": {
    production: 447450,
    deliveries: 497099,
    energyGwh: 12.5,
    sourceId: "OPS_2025Q3",
    url: "https://ir.tesla.com/press-release/tesla-third-quarter-2025-production-deliveries-deployments",
  },
  "2025Q4": {
    production: 434358,
    deliveries: 418227,
    energyGwh: 14.2,
    sourceId: "OPS_2025Q4",
    url: "https://ir.tesla.com/press-release/tesla-fourth-quarter-2025-production-deliveries-deployments",
  },
  "2026Q1": {
    production: 408386,
    deliveries: 358023,
    energyGwh: 8.8,
    sourceId: "OPS_2026Q1",
    url: "https://ir.tesla.com/press-release/tesla-first-quarter-2026-production-deliveries-and-deployments",
  },
  "2026Q2": {
    production: 451758,
    deliveries: 480126,
    energyGwh: 13.5,
    sourceId: "OPS_2026Q2",
    url: "https://ir.tesla.com/press-release/tesla-second-quarter-2026-production-deliveries-and-deployments",
  },
};

const vehicleReconciliations = [];
const vehicleReconciliationProblems = [];
for (const [quarterId, expected] of Object.entries(officialVehicleTotals)) {
  const rows = tables.fact_vehicle_operations.records.filter(
    (record) => record.quarter_id === quarterId,
  );
  const actualProduction = rows.reduce(
    (sum, record) => sum + Number(record.production_units),
    0,
  );
  const actualDeliveries = rows.reduce(
    (sum, record) => sum + Number(record.deliveries_units),
    0,
  );
  const productionDelta = actualProduction - expected.production;
  const deliveryDelta = actualDeliveries - expected.deliveries;
  vehicleReconciliations.push({
    quarter_id: quarterId,
    source_id: expected.sourceId,
    production_sum: actualProduction,
    disclosed_production_total: expected.production,
    production_delta: productionDelta,
    deliveries_sum: actualDeliveries,
    disclosed_delivery_total: expected.deliveries,
    delivery_delta: deliveryDelta,
    source_url: expected.url,
  });
  if (productionDelta !== 0 || deliveryDelta !== 0) {
    vehicleReconciliationProblems.push(
      `${quarterId}: production delta=${productionDelta}, delivery delta=${deliveryDelta}`,
    );
  }
}
addCheck(
  "vehicles.disclosed_totals",
  "Reconciliation",
  vehicleReconciliationProblems.length === 0 ? "PASS" : "FAIL",
  vehicleReconciliationProblems.length === 0
    ? "model-group production and deliveries sum exactly to Tesla's disclosed quarterly totals for all 6 quarters"
    : vehicleReconciliationProblems.join("; "),
);

const companyByQuarter = new Map(
  tables.fact_quarterly_company.records.map((record) => [record.quarter_id, record]),
);
const geographyReconciliations = [];
const geographyProblems = [];
for (const quarterId of periodKeys) {
  const geographySum = tables.fact_geographic_revenue.records
    .filter((record) => record.quarter_id === quarterId)
    .reduce((sum, record) => sum + Number(record.revenue_m), 0);
  const companyRevenue = Number(companyByQuarter.get(quarterId).total_revenue_m);
  const delta = geographySum - companyRevenue;
  geographyReconciliations.push({
    quarter_id: quarterId,
    geographic_revenue_sum_m: geographySum,
    total_company_revenue_m: companyRevenue,
    delta_m: delta,
  });
  if (delta !== 0) {
    geographyProblems.push(`${quarterId}: delta=${delta} USD millions`);
  }
}
addCheck(
  "geography.total_revenue",
  "Reconciliation",
  geographyProblems.length === 0 ? "PASS" : "FAIL",
  geographyProblems.length === 0
    ? "geographic revenue sums exactly to total company revenue for all 6 quarters"
    : geographyProblems.join("; "),
);

const companyReconciliations = [];
const companyProblems = [];
for (const record of tables.fact_quarterly_company.records) {
  const revenueComponents =
    Number(record.automotive_revenue_m) +
    Number(record.energy_revenue_m) +
    Number(record.services_other_revenue_m);
  const revenueDelta = revenueComponents - Number(record.total_revenue_m);
  const calculatedFcf = Number(record.operating_cash_flow_m) - Number(record.capex_m);
  const fcfDelta = calculatedFcf - Number(record.free_cash_flow_m);
  const grossMarginCalculated =
    (Number(record.gross_profit_m) / Number(record.total_revenue_m)) * 100;
  const grossMarginDeltaPp = grossMarginCalculated - Number(record.gross_margin_pct);
  const operatingMarginCalculated =
    (Number(record.operating_income_m) / Number(record.total_revenue_m)) * 100;
  const operatingMarginDeltaPp =
    operatingMarginCalculated - Number(record.operating_margin_pct);
  const expectedEnergy = officialVehicleTotals[record.quarter_id].energyGwh;
  const energyDelta = Number(record.energy_storage_deployed_gwh) - expectedEnergy;

  companyReconciliations.push({
    quarter_id: record.quarter_id,
    revenue_components_m: revenueComponents,
    total_revenue_m: Number(record.total_revenue_m),
    revenue_delta_m: revenueDelta,
    calculated_fcf_m: calculatedFcf,
    reported_fcf_m: Number(record.free_cash_flow_m),
    fcf_delta_m: fcfDelta,
    calculated_gross_margin_pct: Number(grossMarginCalculated.toFixed(4)),
    dataset_gross_margin_pct: Number(record.gross_margin_pct),
    gross_margin_delta_pp: Number(grossMarginDeltaPp.toFixed(4)),
    calculated_operating_margin_pct: Number(operatingMarginCalculated.toFixed(4)),
    dataset_operating_margin_pct: Number(record.operating_margin_pct),
    operating_margin_delta_pp: Number(operatingMarginDeltaPp.toFixed(4)),
    energy_deployment_gwh: Number(record.energy_storage_deployed_gwh),
    disclosed_energy_deployment_gwh: expectedEnergy,
    energy_delta_gwh: energyDelta,
  });

  if (revenueDelta !== 0) {
    companyProblems.push(`${record.quarter_id}: revenue component delta=${revenueDelta}`);
  }
  if (fcfDelta !== 0) {
    companyProblems.push(`${record.quarter_id}: FCF delta=${fcfDelta}`);
  }
  if (Math.abs(grossMarginDeltaPp) > 0.05) {
    companyProblems.push(
      `${record.quarter_id}: gross margin delta=${grossMarginDeltaPp.toFixed(4)} pp`,
    );
  }
  if (Math.abs(operatingMarginDeltaPp) > 0.05) {
    companyProblems.push(
      `${record.quarter_id}: operating margin delta=${operatingMarginDeltaPp.toFixed(4)} pp`,
    );
  }
  if (Math.abs(energyDelta) > 0.0001) {
    companyProblems.push(`${record.quarter_id}: energy deployment delta=${energyDelta}`);
  }
}
addCheck(
  "company.financial_reconciliations",
  "Reconciliation",
  companyProblems.length === 0 ? "PASS" : "FAIL",
  companyProblems.length === 0
    ? "revenue components, FCF, margins (within 0.05 pp rounding tolerance), and energy deployments reconcile for all quarters"
    : companyProblems.join("; "),
);

const q2Fcf = companyReconciliations.find((record) => record.quarter_id === "2026Q2");
addCheck(
  "company.2026q2_fcf",
  "Reconciliation",
  q2Fcf.calculated_fcf_m === -1092 && q2Fcf.fcf_delta_m === 0 ? "PASS" : "FAIL",
  `Q2 2026: ${q2Fcf.calculated_fcf_m} = 4,697 operating cash flow - 5,789 capex (USD millions)`,
);

const dictionaryRequiredColumns = configs.data_dictionary.required;
const addendumProblems = [];
dictionaryAddendum.forEach((record, index) => {
  dictionaryRequiredColumns.forEach((column) => {
    if (typeof record[column] !== "string" || record[column].trim() === "") {
      addendumProblems.push(`record ${index + 1}:${column}`);
    }
  });
});
const effectiveDictionary = [
  ...tables.data_dictionary.records,
  ...dictionaryAddendum,
];
const dictionaryKeys = effectiveDictionary.map(
  (record) => `${record.table_name}.${record.column_name}`,
);
const duplicateDictionaryKeys = dictionaryKeys.filter(
  (key, index) => dictionaryKeys.indexOf(key) !== index,
);
addCheck(
  "data_dictionary.addendum",
  "Documentation",
  addendumProblems.length === 0 &&
    dictionaryAddendum.length === 5 &&
    duplicateDictionaryKeys.length === 0
    ? "PASS"
    : "FAIL",
  addendumProblems.length === 0 &&
    dictionaryAddendum.length === 5 &&
    duplicateDictionaryKeys.length === 0
    ? "five complete provenance/derivation definitions extend the effective dictionary"
    : `missing values=[${addendumProblems.join(", ")}]; count=${dictionaryAddendum.length}; duplicates=[${duplicateDictionaryKeys.join(", ")}]`,
);
const dictionaryPairs = new Set(dictionaryKeys);
const undocumentedColumns = [];
for (const tableName of [
  "fact_quarterly_company",
  "fact_vehicle_operations",
  "fact_geographic_revenue",
]) {
  for (const column of tables[tableName].headers) {
    if (!dictionaryPairs.has(`${tableName}.${column}`)) {
      undocumentedColumns.push(`${tableName}.${column}`);
    }
  }
}
addCheck(
  "data_dictionary.fact_coverage",
  "Documentation",
  undocumentedColumns.length === 0 ? "PASS" : "FAIL",
  undocumentedColumns.length === 0
    ? `all fact-table columns are documented across ${tables.data_dictionary.records.length} authoritative dictionary rows plus ${dictionaryAddendum.length} addendum rows`
    : `undocumented fact-table columns: ${undocumentedColumns.join(", ")}`,
);

const derivedFields = [
  {
    table: "fact_geographic_revenue",
    period: "2025Q4",
    fields: "revenue_m (3 geography rows)",
    derivation:
      "FY2025 geographic revenue less nine-month 2025 geographic revenue",
    source_id: "GEO_2025_10K_DERIVED",
  },
  {
    table: "fact_quarterly_company",
    period: "2026Q2",
    fields: "operating_cash_flow_m, capex_m",
    derivation: "H1 2026 disclosed value less Q1 2026 disclosed value",
    source_id: "FIN_Q2_2026_10Q",
  },
  {
    table: "fact_quarterly_company",
    period: "2026Q2",
    fields: "free_cash_flow_m",
    derivation: "quarterly operating cash flow less quarterly capex",
    source_id: "FIN_Q2_2026_10Q",
  },
  {
    table: "fact_quarterly_company",
    period: "2026Q2",
    fields: "gross_margin_pct, operating_margin_pct",
    derivation: "reported profit or income divided by reported total revenue",
    source_id: "FIN_Q2_2026_10Q",
  },
];

const q2Company = companyByQuarter.get("2026Q2");
const caveats = [
  "gross_margin_pct and operating_margin_pct are stored as percentage points (for example 16.3 means 16.3%), not decimal fractions; Tableau formatting must not multiply them by 100.",
  "Q4 2025 geography is derived and explicitly flagged; do not visually present it as directly disclosed quarterly geography.",
  "Q2 2026 free cash flow is negative but economically valid and must not be rejected by nonnegative-value checks.",
  `Q2 2026 FCF is ${q2Company.free_cash_flow_m} USD millions and reconciles to OCF less capex.`,
  "Automotive Revenue per Delivery Proxy is a derived proxy and must not be labeled ASP.",
];

const statusCounts = checks.reduce(
  (counts, check) => {
    counts[check.status] = (counts[check.status] ?? 0) + 1;
    return counts;
  },
  { PASS: 0, WARN: 0, FAIL: 0 },
);
const overallStatus = statusCounts.FAIL === 0 ? "PASS" : "FAIL";

const results = {
  validated_at_utc: new Date().toISOString(),
  dataset_window: "2025Q1-2026Q2",
  overall_status: overallStatus,
  status_counts: statusCounts,
  row_counts: Object.fromEntries(
    [
      ...Object.entries(tables).map(([name, table]) => [name, table.records.length]),
      ["data_dictionary_addendum", dictionaryAddendum.length],
    ],
  ),
  checks,
  vehicle_reconciliations: vehicleReconciliations,
  geographic_reconciliations: geographyReconciliations,
  company_reconciliations: companyReconciliations,
  derived_fields: derivedFields,
  caveats,
};

await fs.writeFile(
  path.join(scriptDir, "validation_results.json"),
  `${JSON.stringify(results, null, 2)}\n`,
  "utf8",
);

console.log(`DATA VALIDATION: ${overallStatus}`);
console.log(
  `Checks: ${statusCounts.PASS} PASS, ${statusCounts.WARN} WARN, ${statusCounts.FAIL} FAIL`,
);
console.log(
  `Rows: ${Object.entries(results.row_counts)
    .map(([name, count]) => `${name}=${count}`)
    .join(", ")}`,
);
console.log("Wrote validation/validation_results.json");

if (overallStatus !== "PASS") {
  process.exitCode = 1;
}

from __future__ import annotations

import csv
import datetime as dt
import os
import xml.etree.ElementTree as ET
from pathlib import Path

from tableauhyperapi import (
    Connection,
    CreateMode,
    HyperProcess,
    Inserter,
    SqlType,
    TableDefinition,
    TableName,
    Telemetry,
)


SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
DATA_DIR = REPO_ROOT / "data"
WORKBOOK_PATH = SCRIPT_DIR / "tesla_operations_efficiency.twb"
OUTPUT_PATH = SCRIPT_DIR / "tesla_operations_efficiency.hyper"

TABLES = {
    "dim_period.csv": {
        "quarter_id": "text",
        "quarter_label": "text",
        "year": "integer",
        "quarter_num": "integer",
        "period_start": "date",
        "period_end": "date",
        "sort_key": "integer",
    },
    "dim_model_group.csv": {
        "model_group_id": "text",
        "model_group_name": "text",
    },
    "dim_geography.csv": {
        "geography_id": "text",
        "geography_name": "text",
    },
    "fact_quarterly_company.csv": {
        "quarter_id": "text",
        "automotive_revenue_m": "real",
        "total_revenue_m": "real",
        "energy_revenue_m": "real",
        "services_other_revenue_m": "real",
        "gross_profit_m": "real",
        "gross_margin_pct": "real",
        "operating_income_m": "real",
        "operating_margin_pct": "real",
        "operating_cash_flow_m": "real",
        "capex_m": "real",
        "free_cash_flow_m": "real",
        "cash_and_short_term_investments_m": "real",
        "energy_storage_deployed_gwh": "real",
        "source_financial_id": "text",
        "source_operations_id": "text",
    },
    "fact_vehicle_operations.csv": {
        "quarter_id": "text",
        "model_group_id": "text",
        "production_units": "integer",
        "deliveries_units": "integer",
        "lease_accounting_pct": "real",
        "source_id": "text",
    },
    "fact_geographic_revenue.csv": {
        "quarter_id": "text",
        "geography_id": "text",
        "revenue_m": "real",
        "derived_flag": "boolean",
        "derivation_note": "text",
        "source_id": "text",
    },
}


def object_ids() -> dict[str, str]:
    root = ET.parse(WORKBOOK_PATH).getroot()
    result: dict[str, str] = {}
    for element in root.iter():
        if element.tag.endswith("object"):
            caption = element.attrib.get("caption")
            identifier = element.attrib.get("id")
            if caption in TABLES and identifier:
                result[caption] = identifier
    missing = sorted(set(TABLES) - set(result))
    if missing:
        raise RuntimeError(f"Workbook object IDs missing for: {', '.join(missing)}")
    return result


def sql_type(kind: str) -> SqlType:
    return {
        "text": SqlType.text(),
        "integer": SqlType.big_int(),
        "real": SqlType.double(),
        "date": SqlType.date(),
        "boolean": SqlType.bool(),
    }[kind]


def convert(value: str, kind: str):
    if value == "":
        return None
    if kind == "integer":
        return int(value)
    if kind == "real":
        return float(value)
    if kind == "date":
        return dt.date.fromisoformat(value)
    if kind == "boolean":
        return value.strip().lower() == "true"
    return value


def read_rows(file_name: str, columns: dict[str, str]):
    with (DATA_DIR / file_name).open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            yield [convert(row[column], kind) for column, kind in columns.items()]


def main() -> None:
    ids = object_ids()
    settings = {"default_database_version": "2"}
    with HyperProcess(Telemetry.DO_NOT_SEND_USAGE_DATA_TO_TABLEAU, parameters=settings) as process:
        with Connection(
            endpoint=process.endpoint,
            database=OUTPUT_PATH,
            create_mode=CreateMode.CREATE_AND_REPLACE,
        ) as connection:
            connection.catalog.create_schema("Extract")
            inserted = 0
            for file_name, columns in TABLES.items():
                table_name = TableName("Extract", ids[file_name])
                definition = TableDefinition(
                    table_name=table_name,
                    columns=[
                        TableDefinition.Column(column, sql_type(kind))
                        for column, kind in columns.items()
                    ],
                )
                connection.catalog.create_table(definition)
                rows = list(read_rows(file_name, columns))
                with Inserter(connection, definition) as inserter:
                    inserter.add_rows(rows)
                    inserter.execute()
                inserted += len(rows)

    print(
        f"Wrote {OUTPUT_PATH.relative_to(REPO_ROOT)}: "
        f"{len(TABLES)} relationship tables, {inserted} rows"
    )


if __name__ == "__main__":
    main()

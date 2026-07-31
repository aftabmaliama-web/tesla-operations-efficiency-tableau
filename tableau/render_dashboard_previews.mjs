import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const dataDir = path.join(repoRoot, "data");
const previewDir = path.join(scriptDir, "previews");

const C = {
  ink: "#171A20",
  muted: "#5C5E62",
  quiet: "#8E8E8E",
  line: "#D0D1D2",
  grid: "#E8E8E8",
  panel: "#FFFFFF",
  wash: "#F4F4F4",
  white: "#FFFFFF",
  red: "#E82127",
  redSoft: "#F7D7D8",
  build: "#7D8994",
  draw: "#A6B1BA",
  auto: "#262A2E",
  energy: "#777D82",
  services: "#C9CDD0",
  us: "#262A2E",
  china: "#80868B",
  other: "#C9CDD0",
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (quoted) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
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
  if (field || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  const headers = rows[0].map((value, index) =>
    index === 0 ? value.replace(/^\uFEFF/, "") : value,
  );
  return rows.slice(1).filter((values) => values.some(Boolean)).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""])),
  );
}

async function readCsv(name) {
  return parseCsv(await fs.readFile(path.join(dataDir, name), "utf8"));
}

const [periodRows, modelRows, companyRows, vehicleRows, geoRows, geographyRows] =
  await Promise.all([
    readCsv("dim_period.csv"),
    readCsv("dim_model_group.csv"),
    readCsv("fact_quarterly_company.csv"),
    readCsv("fact_vehicle_operations.csv"),
    readCsv("fact_geographic_revenue.csv"),
    readCsv("dim_geography.csv"),
  ]);

const periods = [...periodRows].sort((a, b) => Number(a.sort_key) - Number(b.sort_key));
const quarterIds = periods.map((row) => row.quarter_id);
const labels = periods.map((row) => row.quarter_label.replace(" ", " '").replace("20", ""));
const companyByQuarter = new Map(companyRows.map((row) => [row.quarter_id, row]));
const modelName = new Map(modelRows.map((row) => [row.model_group_id, row.model_group_name]));
const geographyName = new Map(
  geographyRows.map((row) => [row.geography_id, row.geography_name]),
);

const operations = quarterIds.map((quarterId) => {
  const detail = vehicleRows
    .filter((row) => row.quarter_id === quarterId)
    .map((row) => ({
      model: modelName.get(row.model_group_id),
      production: Number(row.production_units),
      deliveries: Number(row.deliveries_units),
    }));
  const production = detail.reduce((sum, row) => sum + row.production, 0);
  const deliveries = detail.reduce((sum, row) => sum + row.deliveries, 0);
  return {
    quarterId,
    detail,
    production,
    deliveries,
    gap: production - deliveries,
    gapPct: (production - deliveries) / production,
    conversion: deliveries / production,
  };
});

const company = quarterIds.map((quarterId) => {
  const row = companyByQuarter.get(quarterId);
  const totalRevenue = Number(row.total_revenue_m);
  const fcf = Number(row.free_cash_flow_m);
  const deliveries = operations.find((candidate) => candidate.quarterId === quarterId).deliveries;
  return {
    quarterId,
    totalRevenue,
    automotiveRevenue: Number(row.automotive_revenue_m),
    energyRevenue: Number(row.energy_revenue_m),
    servicesRevenue: Number(row.services_other_revenue_m),
    grossMargin: Number(row.gross_margin_pct),
    operatingMargin: Number(row.operating_margin_pct),
    fcf,
    fcfMargin: fcf / totalRevenue,
    energyDeployment: Number(row.energy_storage_deployed_gwh),
    autoRevenuePerDelivery: (Number(row.automotive_revenue_m) * 1_000_000) / deliveries,
  };
});

const geography = quarterIds.map((quarterId) => {
  const rows = geoRows.filter((row) => row.quarter_id === quarterId);
  const values = Object.fromEntries(
    rows.map((row) => [geographyName.get(row.geography_id), Number(row.revenue_m)]),
  );
  const total = Object.values(values).reduce((sum, value) => sum + value, 0);
  return {
    quarterId,
    values,
    total,
    derived: rows.some((row) => row.derived_flag.toLowerCase() === "true"),
    derivationNote: rows.find((row) => row.derivation_note)?.derivation_note ?? "",
    sourceId: rows[0]?.source_id ?? "",
  };
});

for (let index = 0; index < operations.length; index += 1) {
  operations[index].qoqGrowth =
    index === 0 ? null : operations[index].deliveries / operations[index - 1].deliveries - 1;
  operations[index].yoyGrowth =
    index < 4 ? null : operations[index].deliveries / operations[index - 4].deliveries - 1;
  company[index].energyGrowth =
    index === 0
      ? null
      : company[index].energyDeployment / company[index - 1].energyDeployment - 1;
}

const latestIndex = quarterIds.length - 1;
const latestOps = operations[latestIndex];
const latestCompany = company[latestIndex];
const latestGeo = geography[latestIndex];
const latestQuarterLabel = periods[latestIndex].quarter_label;

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function n(value) {
  return Number(value.toFixed(2));
}

function fmtUnits(value) {
  return Math.round(value).toLocaleString("en-US");
}

function fmtMoneyM(value) {
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value / 1000).toFixed(2)}B`;
}

function fmtPct(value, decimals = 1) {
  return `${value >= 0 ? "+" : ""}${(value * 100).toFixed(decimals)}%`;
}

function fmtLiteralPct(value, decimals = 1) {
  return `${value.toFixed(decimals)}%`;
}

function baseSvg(content, title) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="900" viewBox="0 0 1440 900" role="img" aria-label="${esc(title)}">
  <rect width="1440" height="900" fill="${C.white}"/>
  <style>
    text { font-family: Arial, Helvetica, sans-serif; fill: ${C.ink}; }
    .eyebrow { font-size: 12px; font-weight: 700; letter-spacing: 1.5px; }
    .title { font-size: 31px; font-weight: 700; letter-spacing: -0.5px; }
    .subtitle { font-size: 14px; fill: ${C.muted}; }
    .panel-title { font-size: 16px; font-weight: 700; }
    .panel-subtitle { font-size: 11px; fill: ${C.muted}; }
    .metric-label { font-size: 11px; fill: ${C.muted}; letter-spacing: .35px; }
    .metric-value { font-size: 28px; font-weight: 700; letter-spacing: -0.4px; }
    .metric-context { font-size: 11px; fill: ${C.muted}; }
    .axis { font-size: 10px; fill: ${C.quiet}; }
    .legend { font-size: 10px; fill: ${C.muted}; }
    .small { font-size: 10px; fill: ${C.muted}; }
  </style>
  ${content}
</svg>`;
}

function header(page, subtitle, filterText = "") {
  return `
    <text x="28" y="28" class="eyebrow">TESLA  /  INTERNAL OPERATING REVIEW</text>
    <rect x="28" y="38" width="44" height="3" fill="${C.red}"/>
    <text x="28" y="69" class="title">${esc(page)}</text>
    <text x="28" y="90" class="subtitle">${esc(subtitle)}</text>
    <text x="1188" y="29" class="eyebrow">LATEST QUARTER</text>
    <text x="1188" y="55" font-size="22" font-weight="700">${esc(latestQuarterLabel)}</text>
    ${
      filterText
        ? `<rect x="1188" y="67" width="224" height="26" rx="4" fill="${C.wash}" stroke="${C.line}"/>
           <text x="1200" y="84" class="small">${esc(filterText)}</text>
           <path d="M1393 77 l5 5 5-5" fill="none" stroke="${C.muted}" stroke-width="1.2"/>`
        : ""
    }
    <line x1="28" y1="105" x2="1412" y2="105" stroke="${C.line}"/>
  `;
}

function card({ x, y, w, h, label, value, context = "", accent = false, neutral = false }) {
  return `
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${neutral ? C.wash : C.white}" stroke="${C.line}"/>
    ${accent ? `<rect x="${x}" y="${y}" width="3" height="${h}" rx="2" fill="${C.red}"/>` : ""}
    <text x="${x + 13}" y="${y + 22}" class="metric-label">${esc(label.toUpperCase())}</text>
    <text x="${x + 13}" y="${y + 62}" class="metric-value">${esc(value)}</text>
    <text x="${x + 13}" y="${y + h - 15}" class="metric-context">${esc(context)}</text>
  `;
}

function panel(x, y, w, h, title, subtitle = "") {
  return `
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${C.panel}" stroke="${C.line}"/>
    <text x="${x + 16}" y="${y + 24}" class="panel-title">${esc(title)}</text>
    ${subtitle ? `<text x="${x + 16}" y="${y + 41}" class="panel-subtitle">${esc(subtitle)}</text>` : ""}
  `;
}

function legend(items, x, y) {
  return items
    .map(
      (item, index) => `
        <rect x="${x + index * 132}" y="${y - 8}" width="12" height="3" fill="${item.color}"/>
        <text x="${x + 17 + index * 132}" y="${y - 3}" class="legend">${esc(item.label)}</text>`,
    )
    .join("");
}

function yGrid(x, y, w, h, min, max, formatter, ticks = 4) {
  const lines = [];
  for (let i = 0; i <= ticks; i += 1) {
    const ratio = i / ticks;
    const yy = y + h - ratio * h;
    const value = min + ratio * (max - min);
    lines.push(
      `<line x1="${x}" y1="${n(yy)}" x2="${x + w}" y2="${n(yy)}" stroke="${C.grid}"/>`,
      `<text x="${x - 8}" y="${n(yy + 3)}" text-anchor="end" class="axis">${esc(formatter(value))}</text>`,
    );
  }
  return lines.join("");
}

function xLabels(x, y, w, labelsToUse, daggerIndex = -1) {
  const step = w / labelsToUse.length;
  return labelsToUse
    .map((label, index) => {
      const shown = index === daggerIndex ? `${label}†` : label;
      return `<text x="${n(x + step * (index + 0.5))}" y="${y}" text-anchor="middle" class="axis">${esc(shown)}</text>`;
    })
    .join("");
}

function productionDeliveryChart(x, y, w, h, compact = false) {
  const top = y + (compact ? 54 : 62);
  const left = x + 62;
  const plotW = w - 82;
  const plotH = h - (compact ? 82 : 96);
  const max = 550000;
  const step = plotW / operations.length;
  const barW = Math.min(48, step * 0.42);
  let svg = panel(
    x,
    y,
    w,
    h,
    "Production vs Deliveries",
    "Quarterly units · bars show production; line shows deliveries",
  );
  svg += yGrid(left, top, plotW, plotH, 0, max, (value) => `${Math.round(value / 1000)}k`);
  const points = [];
  operations.forEach((row, index) => {
    const xx = left + step * (index + 0.5);
    const barH = (row.production / max) * plotH;
    const yy = top + plotH - (row.deliveries / max) * plotH;
    svg += `<rect x="${n(xx - barW / 2)}" y="${n(top + plotH - barH)}" width="${n(barW)}" height="${n(barH)}" rx="2" fill="${C.services}"/>`;
    points.push(`${n(xx)},${n(yy)}`);
  });
  svg += `<polyline points="${points.join(" ")}" fill="none" stroke="${C.ink}" stroke-width="2.5"/>`;
  points.forEach((point, index) => {
    const [cx, cy] = point.split(",");
    svg += `<circle cx="${cx}" cy="${cy}" r="${index === latestIndex ? 4.5 : 3}" fill="${index === latestIndex ? C.red : C.white}" stroke="${index === latestIndex ? C.red : C.ink}" stroke-width="2"/>`;
  });
  svg += xLabels(left, top + plotH + 17, plotW, labels);
  svg += legend(
    [
      { label: "Production", color: C.services },
      { label: "Deliveries", color: C.ink },
    ],
    x + w - 275,
    y + 29,
  );
  return svg;
}

function linePanel({ x, y, w, h, title, subtitle, series, min, max, formatter, zero = false }) {
  const top = y + 60;
  const left = x + 58;
  const plotW = w - 78;
  const plotH = h - 90;
  const step = plotW / labels.length;
  let svg = panel(x, y, w, h, title, subtitle);
  svg += yGrid(left, top, plotW, plotH, min, max, formatter);
  if (zero && min < 0 && max > 0) {
    const zeroY = top + plotH - ((0 - min) / (max - min)) * plotH;
    svg += `<line x1="${left}" y1="${n(zeroY)}" x2="${left + plotW}" y2="${n(zeroY)}" stroke="${C.muted}" stroke-dasharray="4 4"/>`;
  }
  series.forEach((item) => {
    const points = item.values
      .map((value, index) => {
        if (value === null || value === undefined) return null;
        const xx = left + step * (index + 0.5);
        const yy = top + plotH - ((value - min) / (max - min)) * plotH;
        return { index, xx, yy };
      })
      .filter(Boolean);
    svg += `<polyline points="${points.map((point) => `${n(point.xx)},${n(point.yy)}`).join(" ")}" fill="none" stroke="${item.color}" stroke-width="${item.width ?? 2.2}" ${item.dash ? `stroke-dasharray="${item.dash}"` : ""}/>`;
    points.forEach((point) => {
      svg += `<circle cx="${n(point.xx)}" cy="${n(point.yy)}" r="${point.index === latestIndex ? 4 : 2.6}" fill="${point.index === latestIndex && item.latestRed ? C.red : C.white}" stroke="${point.index === latestIndex && item.latestRed ? C.red : item.color}" stroke-width="1.8"/>`;
    });
  });
  svg += xLabels(left, top + plotH + 17, plotW, labels);
  svg += legend(
    series.map((item) => ({ label: item.label, color: item.color })),
    x + w - Math.min(w - 110, series.length * 132),
    y + 29,
  );
  return svg;
}

function barPanel({
  x,
  y,
  w,
  h,
  title,
  subtitle,
  values,
  min,
  max,
  formatter,
  color,
  growthLine = null,
  barLabel = "",
  lineLabel = "",
  showLegend = true,
}) {
  const top = y + 60;
  const left = x + 58;
  const plotW = w - 78;
  const plotH = h - 90;
  const step = plotW / labels.length;
  const barW = Math.min(40, step * 0.5);
  let svg = panel(x, y, w, h, title, subtitle);
  if (showLegend && barLabel && lineLabel) {
    svg += legend(
      [
        { label: barLabel, color },
        { label: lineLabel, color: C.ink },
      ],
      x + w - 260,
      y + 29,
    );
  }
  svg += yGrid(left, top, plotW, plotH, min, max, formatter);
  const zeroY = top + plotH - ((0 - min) / (max - min)) * plotH;
  if (min < 0 && max > 0) {
    svg += `<line x1="${left}" y1="${n(zeroY)}" x2="${left + plotW}" y2="${n(zeroY)}" stroke="${C.muted}"/>`;
  }
  values.forEach((value, index) => {
    const xx = left + step * (index + 0.5);
    const valueY = top + plotH - ((value - min) / (max - min)) * plotH;
    const yTop = Math.min(zeroY, valueY);
    const barH = Math.abs(zeroY - valueY);
    svg += `<rect x="${n(xx - barW / 2)}" y="${n(yTop)}" width="${barW}" height="${n(barH)}" rx="2" fill="${color}"/>`;
  });
  if (growthLine) {
    const points = growthLine.values
      .map((value, index) => {
        if (value === null) return null;
        const xx = left + step * (index + 0.5);
        const yy = top + plotH - (value - growthLine.min) / (growthLine.max - growthLine.min) * plotH;
        return { index, xx, yy };
      })
      .filter(Boolean);
    svg += `<polyline points="${points.map((point) => `${n(point.xx)},${n(point.yy)}`).join(" ")}" fill="none" stroke="${C.ink}" stroke-width="2"/>`;
    points.forEach((point) => {
      svg += `<circle cx="${n(point.xx)}" cy="${n(point.yy)}" r="${point.index === latestIndex ? 4 : 2.5}" fill="${point.index === latestIndex ? C.red : C.white}" stroke="${point.index === latestIndex ? C.red : C.ink}" stroke-width="1.7"/>`;
    });
  }
  svg += xLabels(left, top + plotH + 17, plotW, labels);
  return svg;
}

function stackedPanel({
  x,
  y,
  w,
  h,
  title,
  subtitle,
  keys,
  keyColors,
  values,
  max,
  formatter,
  normalized = false,
  daggerIndex = -1,
  showLegend = true,
}) {
  const top = y + 59;
  const left = x + 55;
  const plotW = w - 75;
  const plotH = h - 89;
  const step = plotW / labels.length;
  const barW = Math.min(46, step * 0.52);
  let svg = panel(x, y, w, h, title, subtitle);
  svg += yGrid(left, top, plotW, plotH, 0, normalized ? 1 : max, formatter);
  values.forEach((row, index) => {
    const total = keys.reduce((sum, key) => sum + row[key], 0);
    let cumulative = 0;
    keys.forEach((key) => {
      const value = normalized ? row[key] / total : row[key];
      const barH = (value / (normalized ? 1 : max)) * plotH;
      const xx = left + step * (index + 0.5) - barW / 2;
      const yy = top + plotH - cumulative - barH;
      svg += `<rect x="${n(xx)}" y="${n(yy)}" width="${n(barW)}" height="${n(barH + 0.3)}" fill="${keyColors[key]}"/>`;
      cumulative += barH;
    });
  });
  svg += xLabels(left, top + plotH + 17, plotW, labels, daggerIndex);
  if (showLegend) {
    svg += legend(
      keys.map((key) => ({ label: key, color: keyColors[key] })),
      x + w - Math.min(w - 110, keys.length * 132),
      y + 29,
    );
  }
  return svg;
}

function gapByModelPanel(x, y, w, h) {
  const top = y + 58;
  const left = x + 60;
  const plotW = w - 82;
  const plotH = h - 87;
  const step = plotW / labels.length;
  const maxAbs = 60000;
  const zeroY = top + plotH / 2;
  let svg = panel(
    x,
    y,
    w,
    h,
    "Production–Delivery Gap by Model Group",
    "Above zero = inventory build signal · below zero = inventory drawdown signal",
  );
  svg += `<rect x="${left}" y="${top}" width="${plotW}" height="${plotH / 2}" fill="#F7F8F8"/>`;
  svg += `<rect x="${left}" y="${zeroY}" width="${plotW}" height="${plotH / 2}" fill="#FAFAFA"/>`;
  svg += `<line x1="${left}" y1="${zeroY}" x2="${left + plotW}" y2="${zeroY}" stroke="${C.muted}"/>`;
  svg += `<text x="${left - 7}" y="${top + 4}" text-anchor="end" class="axis">+60k</text>`;
  svg += `<text x="${left - 7}" y="${zeroY + 3}" text-anchor="end" class="axis">0</text>`;
  svg += `<text x="${left - 7}" y="${top + plotH}" text-anchor="end" class="axis">−60k</text>`;
  svg += `<text x="${x + w - 18}" y="${y + 48}" text-anchor="end" class="small">Latest gap %  ${fmtPct(latestOps.gapPct)}</text>`;
  operations.forEach((row, index) => {
    const xx = left + step * (index + 0.5);
    let positiveOffset = 0;
    let negativeOffset = 0;
    row.detail.forEach((detail, modelIndex) => {
      const gap = detail.production - detail.deliveries;
      const height = Math.abs(gap / maxAbs) * (plotH / 2);
      const yy =
        gap >= 0
          ? zeroY - positiveOffset - height
          : zeroY + negativeOffset;
      svg += `<rect x="${n(xx - 17)}" y="${n(yy)}" width="34" height="${n(height)}" fill="${modelIndex === 0 ? C.auto : C.services}"/>`;
      if (gap >= 0) positiveOffset += height;
      else negativeOffset += height;
    });
  });
  svg += xLabels(left, top + plotH + 17, plotW, labels);
  svg += legend(
    [
      { label: "Model 3 / Y", color: C.auto },
      { label: "Other Models", color: C.services },
    ],
    x + w - 285,
    y + 29,
  );
  return svg;
}

function executiveDashboard() {
  const cards = [
    {
      x: 28,
      w: 167,
      label: "Total Deliveries",
      value: fmtUnits(latestOps.deliveries),
      context: `${latestQuarterLabel} units`,
      accent: true,
    },
    {
      x: 204,
      w: 190,
      label: "Delivery Growth",
      value: `${fmtPct(latestOps.yoyGrowth)} YoY`,
      context: `${fmtPct(latestOps.qoqGrowth)} QoQ`,
      accent: true,
    },
    {
      x: 403,
      w: 167,
      label: "Total Production",
      value: fmtUnits(latestOps.production),
      context: `${latestQuarterLabel} units`,
    },
    {
      x: 579,
      w: 188,
      label: "Prod.–Delivery Gap",
      value: `−${fmtUnits(Math.abs(latestOps.gap))}`,
      context: "inventory drawdown signal",
      neutral: true,
    },
    {
      x: 776,
      w: 140,
      label: "Gross Margin",
      value: fmtLiteralPct(latestCompany.grossMargin),
      context: "percentage points",
    },
    {
      x: 925,
      w: 140,
      label: "Operating Margin",
      value: fmtLiteralPct(latestCompany.operatingMargin),
      context: "percentage points",
    },
    {
      x: 1074,
      w: 150,
      label: "Free Cash Flow",
      value: fmtMoneyM(latestCompany.fcf),
      context: latestQuarterLabel,
    },
    {
      x: 1233,
      w: 179,
      label: "Energy Storage",
      value: `${latestCompany.energyDeployment.toFixed(1)} GWh`,
      context: `${fmtPct(latestCompany.energyGrowth)} QoQ`,
    },
  ]
    .map((item) => card({ ...item, y: 121, h: 116 }))
    .join("");

  const revenueFcf = barPanel({
    x: 900,
    y: 261,
    w: 512,
    h: 355,
    title: "Operations to Economics",
    subtitle: "Quarterly revenue and free cash flow",
    values: company.map((row) => row.totalRevenue),
    min: 0,
    max: 32000,
    formatter: (value) => `$${Math.round(value / 1000)}B`,
    color: C.services,
    barLabel: "Revenue",
    lineLabel: "FCF",
    growthLine: {
      values: company.map((row) => row.fcf),
      min: -1500,
      max: 4500,
    },
  });

  const insight = `
    <rect x="28" y="642" width="1384" height="224" rx="5" fill="${C.wash}" stroke="${C.line}"/>
    <text x="48" y="672" class="eyebrow">EXECUTIVE SUMMARY</text>
    <text x="48" y="711" font-size="24" font-weight="700">${esc(latestQuarterLabel)} deliveries exceeded production by ${fmtUnits(Math.abs(latestOps.gap))} units.</text>
    <text x="48" y="739" font-size="14" fill="${C.muted}">This is an inventory drawdown signal—not an inherently positive or adverse condition.</text>
    <line x1="48" y1="762" x2="1390" y2="762" stroke="${C.line}"/>
    <text x="48" y="794" font-size="13" font-weight="700">${fmtPct(latestOps.yoyGrowth)} YoY</text>
    <text x="137" y="794" font-size="13" fill="${C.muted}">delivery growth</text>
    <text x="332" y="794" font-size="13" font-weight="700">${fmtPct(latestOps.qoqGrowth)} QoQ</text>
    <text x="425" y="794" font-size="13" fill="${C.muted}">delivery growth</text>
    <text x="626" y="794" font-size="13" font-weight="700">${fmtLiteralPct(latestCompany.operatingMargin)}</text>
    <text x="667" y="794" font-size="13" fill="${C.muted}">operating margin</text>
    <text x="892" y="794" font-size="13" font-weight="700">${fmtMoneyM(latestCompany.fcf)}</text>
    <text x="949" y="794" font-size="13" fill="${C.muted}">free cash flow</text>
    <text x="1134" y="794" font-size="13" font-weight="700">${latestCompany.energyDeployment.toFixed(1)} GWh</text>
    <text x="1204" y="794" font-size="13" fill="${C.muted}">deployed</text>
    <text x="48" y="837" class="small">Management question: How effectively is production capacity converting into deliveries, and what are the financial consequences?</text>
  `;

  return baseSvg(
    header(
      "EXECUTIVE PULSE",
      "Latest-quarter operating and financial summary",
    ) +
      cards +
      productionDeliveryChart(28, 261, 848, 355, true) +
      revenueFcf +
      insight,
    "Tesla Executive Pulse dashboard preview",
  );
}

function vehicleDashboard() {
  const productionMix = operations.map((row) =>
    Object.fromEntries(row.detail.map((detail) => [detail.model, detail.production])),
  );
  const deliveryMix = operations.map((row) =>
    Object.fromEntries(row.detail.map((detail) => [detail.model, detail.deliveries])),
  );
  const mixColors = { "Model 3/Y": C.auto, "Other Models": C.services };
  const conversion = linePanel({
    x: 953,
    y: 122,
    w: 459,
    h: 292,
    title: "Delivery Conversion Ratio",
    subtitle: "Deliveries ÷ production",
    series: [
      {
        label: "Conversion",
        color: C.ink,
        values: operations.map((row) => row.conversion),
        latestRed: true,
      },
    ],
    min: 0.8,
    max: 1.15,
    formatter: (value) => `${Math.round(value * 100)}%`,
  });
  const growth = linePanel({
    x: 728,
    y: 639,
    w: 684,
    h: 228,
    title: "Delivery Growth",
    subtitle: "YoY headline · QoQ comparison",
    series: [
      {
        label: "YoY",
        color: C.ink,
        width: 2.7,
        values: operations.map((row) => row.yoyGrowth),
        latestRed: true,
      },
      {
        label: "QoQ",
        color: C.quiet,
        dash: "5 4",
        values: operations.map((row) => row.qoqGrowth),
      },
    ],
    min: -0.25,
    max: 0.4,
    formatter: (value) => `${Math.round(value * 100)}%`,
    zero: true,
  });
  return baseSvg(
    header(
      "VEHICLE OPERATIONS",
      "Production, delivery conversion, model mix and inventory direction",
      "Model group  ·  All",
    ) +
      productionDeliveryChart(28, 122, 901, 292, true) +
      conversion +
      stackedPanel({
        x: 28,
        y: 436,
        w: 684,
        h: 181,
        title: "Production Mix",
        subtitle: "Model-group contribution to total production",
        keys: ["Model 3/Y", "Other Models"],
        keyColors: mixColors,
        values: productionMix,
        max: 500000,
        formatter: (value) => `${Math.round(value / 1000)}k`,
      }) +
      stackedPanel({
        x: 728,
        y: 436,
        w: 684,
        h: 181,
        title: "Delivery Mix",
        subtitle: "Model-group contribution to total deliveries",
        keys: ["Model 3/Y", "Other Models"],
        keyColors: mixColors,
        values: deliveryMix,
        max: 550000,
        formatter: (value) => `${Math.round(value / 1000)}k`,
      }) +
      gapByModelPanel(28, 639, 684, 228) +
      growth +
      `<text x="28" y="889" class="small">Gap semantics are neutral: production &gt; deliveries = inventory build signal; deliveries &gt; production = inventory drawdown signal.</text>`,
    "Tesla Vehicle Operations dashboard preview",
  );
}

function economicsDashboard() {
  const revenueMix = company.map((row) => ({
    Automotive: row.automotiveRevenue,
    Energy: row.energyRevenue,
    Services: row.servicesRevenue,
  }));
  const geoValues = geography.map((row) => row.values);
  const daggerIndex = geography.findIndex((row) => row.derived);
  const cards = [
    ["Total Revenue", fmtMoneyM(latestCompany.totalRevenue), latestQuarterLabel],
    ["Automotive", fmtMoneyM(latestCompany.automotiveRevenue), "revenue"],
    ["Energy", fmtMoneyM(latestCompany.energyRevenue), "revenue"],
    ["Services", fmtMoneyM(latestCompany.servicesRevenue), "revenue"],
    ["Gross Margin", fmtLiteralPct(latestCompany.grossMargin), "percentage points"],
    ["Operating Margin", fmtLiteralPct(latestCompany.operatingMargin), "percentage points"],
    ["Free Cash Flow", fmtMoneyM(latestCompany.fcf), `${fmtPct(latestCompany.fcfMargin)} margin`],
    ["Auto Rev. / Delivery", `$${Math.round(latestCompany.autoRevenuePerDelivery / 1000)}k`, "proxy · not ASP"],
    ["Energy Deployment", `${latestCompany.energyDeployment.toFixed(1)} GWh`, `${fmtPct(latestCompany.energyGrowth)} QoQ`],
  ]
    .map(([label, value, context], index) =>
      card({
        x: 28 + index * 154,
        y: 120,
        w: index === 8 ? 152 : 145,
        h: 100,
        label,
        value,
        context,
        accent: index === 0,
      }),
    )
    .join("");

  const margins = linePanel({
    x: 747,
    y: 242,
    w: 665,
    h: 230,
    title: "Margin Trends",
    subtitle: "Reported margins · percentage-point scale",
    series: [
      {
        label: "Gross margin",
        color: C.ink,
        width: 2.7,
        values: company.map((row) => row.grossMargin),
        latestRed: true,
      },
      {
        label: "Operating margin",
        color: C.quiet,
        dash: "5 4",
        values: company.map((row) => row.operatingMargin),
      },
    ],
    min: 0,
    max: 24,
    formatter: (value) => `${Math.round(value)}%`,
  });

  const fcf = barPanel({
    x: 28,
    y: 494,
    w: 430,
    h: 185,
    title: "FCF & FCF Margin",
    subtitle: "USD millions; line shows FCF margin",
    values: company.map((row) => row.fcf),
    min: -1500,
    max: 4500,
    formatter: (value) => `${value < 0 ? "−" : ""}$${Math.round(Math.abs(value) / 1000)}B`,
    color: C.services,
    barLabel: "FCF",
    lineLabel: "FCF margin",
    growthLine: {
      values: company.map((row) => row.fcfMargin),
      min: -0.06,
      max: 0.18,
    },
  });
  const autoProxy = linePanel({
    x: 474,
    y: 494,
    w: 459,
    h: 185,
    title: "Auto Revenue / Delivery Proxy",
    subtitle: "Automotive revenue ÷ deliveries · not an ASP",
    series: [
      {
        label: "Proxy",
        color: C.ink,
        values: company.map((row) => row.autoRevenuePerDelivery),
        latestRed: true,
      },
    ],
    min: 30000,
    max: 56000,
    formatter: (value) => `$${Math.round(value / 1000)}k`,
  });
  const energy = barPanel({
    x: 949,
    y: 494,
    w: 463,
    h: 185,
    title: "Energy Deployments & Growth",
    subtitle: "GWh bars; QoQ growth line",
    values: company.map((row) => row.energyDeployment),
    min: 0,
    max: 16,
    formatter: (value) => `${Math.round(value)}`,
    color: C.services,
    barLabel: "Deployments",
    lineLabel: "QoQ growth",
    showLegend: false,
    growthLine: {
      values: company.map((row) => row.energyGrowth),
      min: -0.45,
      max: 0.6,
    },
  });

  return baseSvg(
    header(
      "ECONOMICS & GEOGRAPHY",
      "Revenue, margins, cash generation and geographic mix",
      "Geography  ·  All",
    ) +
      cards +
      stackedPanel({
        x: 28,
        y: 242,
        w: 703,
        h: 230,
        title: "Revenue Mix",
        subtitle: "Quarterly USD millions · components reconcile to total revenue",
        keys: ["Automotive", "Energy", "Services"],
        keyColors: {
          Automotive: C.auto,
          Energy: C.energy,
          Services: C.services,
        },
        values: revenueMix,
        max: 32000,
        formatter: (value) => `$${Math.round(value / 1000)}B`,
      }) +
      margins +
      fcf +
      autoProxy +
      energy +
      stackedPanel({
        x: 28,
        y: 701,
        w: 430,
        h: 162,
        title: "Geographic Revenue Share†",
        subtitle: "Q4 2025 derived · 100% quarterly share",
        keys: ["United States", "China", "Other International"],
        keyColors: {
          "United States": C.us,
          China: C.china,
          "Other International": C.other,
        },
        values: geoValues,
        normalized: true,
        max: 1,
        formatter: (value) => `${Math.round(value * 100)}%`,
        daggerIndex,
        showLegend: false,
      }) +
      stackedPanel({
        x: 474,
        y: 701,
        w: 938,
        h: 162,
        title: "Geographic Revenue Trend†",
        subtitle: "U.S. / China / Other International · quarterly USD millions",
        keys: ["United States", "China", "Other International"],
        keyColors: {
          "United States": C.us,
          China: C.china,
          "Other International": C.other,
        },
        values: geoValues,
        max: 32000,
        formatter: (value) => `$${Math.round(value / 1000)}B`,
        daggerIndex,
      }) +
      `<text x="28" y="887" class="small">† Q4 2025 geographic revenue derived from FY2025 less 9M 2025 reported revenue.</text>`,
    "Tesla Economics and Geography dashboard preview",
  );
}

await fs.mkdir(previewDir, { recursive: true });
const dashboards = [
  ["executive_pulse", executiveDashboard()],
  ["vehicle_operations", vehicleDashboard()],
  ["economics_geography", economicsDashboard()],
];

let sharp = null;
try {
  try {
    sharp = (await import("sharp")).default;
  } catch {
    const moduleRoot =
      process.env.WORKSPACE_NODE_MODULES ?? path.join(scriptDir, "node_modules");
    sharp = (
      await import(pathToFileURL(path.join(moduleRoot, "sharp", "lib", "index.js")).href)
    ).default;
  }
} catch (error) {
  console.warn(`PNG rendering unavailable; SVG output will still be written: ${error.message}`);
}

for (const [name, svg] of dashboards) {
  const svgPath = path.join(previewDir, `${name}.svg`);
  await fs.writeFile(svgPath, svg, "utf8");
  if (sharp) {
    await sharp(Buffer.from(svg)).png().toFile(path.join(previewDir, `${name}.png`));
  }
  console.log(`Wrote ${path.relative(process.cwd(), svgPath)}${sharp ? " and PNG" : ""}`);
}

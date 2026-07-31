# Tesla-Like Minimal Style Tokens

Design specifications for the Tableau dashboards.

## Palette

| Role | Hex | Use |
|---|---|---|
| Canvas | `#ffffff` | Dashboard background |
| Primary text | `#171a20` | Titles, KPI values, direct labels |
| Secondary text | `#5c5e62` | Subtitles, units, source notes |
| Neutral fill | `#f4f4f4` | KPI cards and quiet section separation |
| Divider | `#d0d1d2` | Minimal structural rules |
| Accent red | `#e82127` | Selection, exception, or one emphasized series only |
| Positive/neutral comparison | `#3e6b57` | Optional positive change; use sparingly |

## Typography

- Primary: Tableau Book / Tableau Medium when available
- Fallback: Arial
- Page title: 22-26 pt, semibold
- KPI value: 24-32 pt
- Section title: 12-14 pt, semibold
- Body and axes: 9-11 pt
- Source and derivation notes: 8-9 pt

## Layout

- Desktop canvas target: 1,366 × 850 px
- Outer margin: 16-24 px
- Section gap: 12-16 px
- KPI card gap: 8-12 px
- Card padding: 12-16 px
- Borders: none by default; use a single light divider only when whitespace is insufficient

## Chart rules

- Final-point labels are used when they reduce legend dependence.
- Production and deliveries may use black and medium gray; reserve red for the gap or an exception.
- Use line charts for quarterly trends and bars for model/geography comparisons.
- Excluded treatments: 3D marks, gradients, automotive imagery, and decorative gauges.
- Make derived Q4 2025 geography identifiable in the tooltip or source note.

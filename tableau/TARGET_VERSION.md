# Tableau Target

- Intended authoring and review application: Tableau Desktop 2026.2.1.
- Workbook XML compatibility envelope: Tableau workbook schema `18.1`.
- Rationale: Tableau Desktop 2026.2.1 can open and upgrade an older workbook, while keeping the serialized workbook on a mature schema avoids unnecessary version-specific dependencies and improves portability.
- The workbook uses relationships, a Hyper extract, a CSV refresh connection,
  calculated fields, filter cards, dashboard text, and standard marks only. It
  does not use 2026.2-only features.
- Tableau Public 2026.2.1 is installed and opens the workbook.

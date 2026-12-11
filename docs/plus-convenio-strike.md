# Plus Convenio: legal strike days

## Change — 2026-12-11

The calendar already supports `HUELGA_LEGAL`. The shared Plus Convenio counter incorrectly included this status, producing one estimated unit in monthly summaries and in payroll facts. If SAP had no corresponding valuation, the comparison listed the date as pending.

Exclude `HUELGA_LEGAL` in `plusConvenioCount`. Apply this rule to each user's explicitly recorded day, for all contract profiles. Do not mark a shared date as a strike for other users. Preserve the existing FEST and family medical full-day permission exclusions.

The monthly summary and `metro-payroll-facts-v1` export share this counter. Existing export refresh on calendar/profile loading regenerates the values; no SAP reimport or database migration is needed. A known zero on a strike date no longer creates a missing-valuation pending date; an explicit nonzero SAP valuation will still be compared.

## Checks and status

Local regression run: 23 tests passed across strike, monthly concepts, SAP comparison and compensation suites.

Regression coverage exercises the real calculation functions for part-time T8 and full-time T4, the monthly total, exported daily units, and a month of dated SAP Plus Convenio values with no strike entry. Existing rest and permission behavior is covered.

Candidate until the user confirms the corrected behavior in the app. No personal calendar, identity or SAP data is committed. Base: `01a3fab5af0ce58a9ad231dd24a682578acab74e`.

Only Plus Convenio is changed. Hora Nona rules, future-date pending presentation, other strike concepts and contract tables are outside this change.

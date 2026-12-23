# Work log

Dated record of progress, as the internship's submission rules require. Dates and work come from the Git history.

| Date | Work done | Decisions and problems | Evidence |
|---|---|---|---|
| 2026-12-23 | First complete version: billing engine, REST API, analytics pages, migrations, tests, Docker and CI | Revenue changes go into an append-only ledger, so past figures can be recomputed | Commit `742a3de`, [decisions](ARCHITECTURE.md#decisions) |
| 2026-12-23 | Rewrote the retention query | It rescanned the ledger for every cell: 559 ms before, 11.5 ms after | Commit `7afa8af`, [benchmark](TEST_EVIDENCE.md#benchmark) |
| 2026-12-23 | Requirements, architecture, API, user guide, test evidence, slides and screenshots | | Commit `6a819a3`, [`docs/evidence`](evidence) |
| 2026-12-23 | Redesigned the interface with light and dark themes; refreshed screenshots and slides | Browser tests now cover both themes | Commit `a9fb888`, `docs/evidence/browser.txt` |
| 2026-12-23 | Docker stack moved to port 3100, configurable with `APP_PORT` | Port 3000 is often taken. One setting now drives both the port and the allowed sign-in origin | Commit `0888ce3` |
| 2026-12-24 | Final check against the handbook: added this log and replaced the diagrams with images | GitHub did not always display Mermaid diagrams | `docs/diagrams/` |

## Mentor review notes

| Date | Feedback | Action taken |
|---|---|---|
| | | |

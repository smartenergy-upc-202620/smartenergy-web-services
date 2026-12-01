# Sprint 4 — US08 / US09

Implementation based on the project's documented criteria, starting from `develop`.
The new HTTP controllers are registered before the original measurement controller so static routes are not captured by `/:id`. The gateway remains a proxy. Domain logic uses no framework or ORM; application use cases use the existing measurement repository. No schema change is needed: results are calculated on demand from stored readings, not persisted as independent recommendations or actions.

## API Gateway
- `GET /api/v1/measurements/recommendations?deviceId=...&tariffPerKwh=0.7` — US08. Required deviceId; optional UTC from/to and positive tariff. Minimum 3 readings. Results ordered by estimated kWh saved. Estimates are independent, potentially overlapping, and must not be added or presented as actual savings. Lima time is UTC-5. Thresholds: peak strictly above 150% of average; off-hours strictly above 25% of total; increasing trend strictly above 10%. Priority high >=20%, medium >=10%, otherwise low. The response includes `estimatedSavingCost` in PEN when a tariff is provided; otherwise null. Recommendations are generated dynamically.
- `GET /api/v1/measurements/savings-evaluation?deviceId=...&actionDate=2026-11-15T00:00:00.000Z&windowDays=7` — US09. UTC actionDate, default 7 days, allowed integer 1–90. Two adjacent inclusive windows, at least two readings each, completed after window. Percentage is null when baseline is zero. `insufficient_data` uses null difference/percentage/savedKwh. A difference in measured energy does not itself prove that an action caused the change.
- Swagger: `http://localhost:3000/docs`; OpenAPI: `/docs-json`.

## Verification
- `pnpm exec jest --runInBand --runTestsByPath apps/energy-monitoring-service/src/domain/services/sprint4-savings.spec.ts`
- `node scripts/sprint4-smoke.mjs <evidence-directory>` — creates uniquely identified test readings in the local database, checks HTTP responses and writes JSON evidence. No cloud writes.
- Import `postman/SmartEnergy.Sprint4.postman_collection.json` in Postman and run in order; the collection uses localhost only and generates unique IDs for the data. Gherkin files are specifications, not proof of a Cucumber run.

Record the actual test counts, commit IDs, and deployment after execution. The preliminary report's 301 tests and ten commit IDs are not results of this implementation.

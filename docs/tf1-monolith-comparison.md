# SmartEnergy TF1 — Experimental architecture comparison

## Provenance
This is a retrospective implementation of a **modular monolith reference**, created after the distributed implementation. Git history starts with four NestJS applications; this document does not imply that a historical monolith was developed before the microservices. Both topologies reuse business code from release baseline `c34399139b8f9cb1cbf0fdb93ee457ce5f084fbd`. No changes to the running cloud system are necessary.

## Architecture A — reference monolith

```mermaid
flowchart TB
  Client[HTTP client] --> App
  subgraph App[Single NestJS process · port 3100]
    HTTP[REST controllers and operator guard]
    Identity[Identity & Access module]
    Energy[Energy Monitoring module]
    Alert[Alerting module]
    HTTP --> Identity
    HTTP --> Energy
    HTTP --> Alert
    Flow[Local monitoring orchestration] --> Energy
    Flow --> Alert
    HTTP --> Flow
    Identity --> DS[Shared TypeORM DataSource]
    Energy --> DS
    Alert --> DS
  end
  DS --> DB[(PostgreSQL tf1_monolith · public schema)]
```

## Architecture B — distributed release

```mermaid
flowchart TB
  Client[HTTP client] --> Gateway[API Gateway · 3000]
  Gateway -->|HTTP| Identity[User Service · 3001]
  Gateway -->|HTTP| Energy[Energy Monitoring Service · 3002]
  Gateway -->|HTTP| Alert[Alert Service · 3003]
  Identity --> IS[(identity_access)]
  Energy --> ES[(energy_monitoring)]
  Alert --> AS[(alerting)]
  subgraph DB[PostgreSQL tf1_micro]
    IS
    ES
    AS
  end
```

## Refactoring mapping

The reference deliberately composes the same use cases, domain rules, controllers and repositories inside one runtime. The target replaces this composition with three independent composition roots and the Gateway. This is an executable comparison of extraction boundaries, not fabricated chronological evidence.

| Aspect | Reference | Target |
| --- | --- | --- |
| Composition | One application; three bounded-context modules | Three business apps plus API Gateway |
| Integration | In-process calls through exported use cases | Explicit HTTP requests via DownstreamProxy |
| Operator permission | Local JWT verification and local user use case | User Service profile verification via HTTP |
| Data | One DataSource and public schema | Separate DataSources and owned schemas |
| Build/deploy units | One | Four |
| Operational coupling | Common process, single restart | Independently restartable processes |
| Shared implementation | Domain, application, adapters, controllers | Same business implementation |
| Added complexity | Composition and guard | HTTP contracts, authentication boundary, timeout handling, service URLs |
| Shared failure domain | PostgreSQL server | PostgreSQL server; no HA or physical database isolation claimed |

Extraction procedure demonstrated by the two executable variants: identify context boundaries; expose their use cases via REST controllers; replace in-process orchestration by Gateway requests; assign each service its own composition root and schema; preserve API semantics with contract regression; independently start and stop processes. The target is the existing release rather than a newly rewritten copy. The reference has a shared schema, so persistence deployment is intentionally different. The comparison does not claim identical OpenAPI metadata for every route.

## Reproducible tests

The GitHub Actions workflow builds both topologies, runs the original Jest suite, provisions two **disposable** databases on one isolated PostgreSQL 17 container, applies migrations only to the distributed DB, and runs the monolith against its separate database. Monolith startup requires an explicit experimental flag, loopback address and database name `tf1_monolith`. It never connects to Render. The monolith uses synchronize only for this disposable reference.

The comparison script checks identity, operator permission, nine stories, absence of data, invalid requests, normal and peak reading, and persistent alerts. Generated identifiers and timestamps are excluded from the normalized comparison; status and explicit assertions are checked for negative cases. It warms each architecture then measures 90 sequential reads per architecture, alternating ordering across three endpoints. It reports p50/p95/mean/max without asserting that distributed architecture is inherently faster. It stops the standalone alert service and observes the remaining distributed endpoints, then stops the single monolith process and observes its endpoints. This compares **process boundaries**, not an equivalent exception thrown inside a module.

Evidence is uploaded as `tf1-architecture-evidence` (summary.json, equivalence.json, latency.csv, faults.json, application logs). Actual results must be read from the run; no predicted numbers are reported here. A successful loopback experiment does not establish cloud performance, load capacity or a production readiness guarantee.

## Local use
Build with `pnpm build:monolith-reference`. To run the isolated experiment, set explicit experimental local database credentials and use `pnpm start:monolith-reference`. Do not reuse production credentials or databases. Use the CI workflow for automatic creation and cleanup of disposable resources. No changes to Render, release branch or Trakto.

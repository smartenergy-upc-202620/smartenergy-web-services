# SmartEnergy TF1 — Candidate release gate

The public portal is intended for synthetic academic datasets only. Production deployment requires a tested operator account, explicit browser origins and a shared internal write key. No database schema changes are required.

- Register a synthetic operator through the existing registration API; retain only the server-generated UUID for configuration.
- Configure SMARTENERGY_OPERATOR_IDS (comma-separated approved UUIDs) and SMARTENERGY_PORTAL_ORIGINS (exact HTTPS origins) on the Gateway.
- Generate a new high-entropy SMARTENERGY_WRITE_KEY of at least 32 characters. Configure the identical secret on Gateway, Energy Monitoring and Alert services through the provider. Never commit it.
- JWT validation remains with User Service. The user-selected role alone does not grant operator access.
- Coordinate the other team's environment before promoting to develop: legacy write endpoints require operator authorisation in production, and direct writes require the internal key.
- Automatic workflow: POST /api/v1/operator/monitoring/readings. A partial/unknown result must not be blindly retried.
- Verify /api/v1/system/readiness, all nine stories, direct and anonymous write rejection, operator login, normal and peak readings and the public portal.
- Preserve current deployment revisions and settings for rollback. No destructive data action.

CI includes TypeScript, Jest coverage, four builds, isolated PostgreSQL, HTTP business workflows and Chromium acceptance. Local CI latency does not establish Render latency. This academic system is not a production multi-tenant platform; public reads and unpaginated aggregation remain limitations. Do not place real personal or customer data in the public environment.

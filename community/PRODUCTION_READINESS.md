# Stage 13H — infrastructure preparation, staging only
No production deployment, provisioning, payments, liquidity, DNS, or wallet changes authorized.
## Changes
Shared strict TLS staging database configuration rejects SSL overrides in URLs and identical normalized host/port/database targets. This does not prove isolation across aliases or poolers: verify separately. Bounded pool, connection and statement timeouts. Liveness and readiness endpoints expose only status; staging readiness checks all eleven migration ledger entries, local preview checks disposable database connectivity. Neither is a full security or dependency check.
## Launch blockers
- Legacy index.js is an alternate entrypoint with unauthenticated purchase writes and fallback prices. Do not deploy it. server.js mounts legacy routes; review their full access control before release. No legacy endpoint changes in this stage.
- Production community mounting remains intentionally disabled. No production environment configured.
- Admin MFA, idle timeout, step-up, independent audit, dependency lockfile and vulnerability review, trusted proxy and least privilege, real mail, KYC and legal policy, treasury designation, Safe guard/module checks, final monitoring and load tests remain pending.
- Trading not launched; no liquidity deposit or LP lock required for local testing.
## Backup and rollback runbook (not executed)
Use a dedicated synthetic staging database, PostgreSQL client matching server version, approved operator credentials through environment, not arguments or logs. Record commit and migration ledger. Create encrypted restricted backup with pg_dump custom format, verify checksum, restore using pg_restore into a NEW isolated disposable database (never use --clean against existing data). Compare migration ledger, schema and synthetic row counts, exercise login and revocation, document RPO/RTO. Delete synthetic backups under agreed retention. No real member export or production restore authorized.
Rollback: stop traffic, revert to last tested immutable artifact only after checking schema compatibility; never blindly reverse migrations or overwrite DB. Restore only with separately authorized recovery plan. Verify live/ready, login, permissions and payment disabled before reopening. Existing release remains unchanged.
## Monitoring
Probe /api/community/health/live and /api/community/health/ready only on approved staging. No external monitoring service configured. Alert on repeated readiness failures, elevated 5xx and rate limit spikes; redact all credentials, session tokens, emails and wallet signatures. No actual alert delivery or performance benchmark established.

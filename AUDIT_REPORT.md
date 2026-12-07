# Pass Vault migration security review

Baseline reviewed at `2973337`. The review covered architecture and deployment documentation, account and MFA gates, vault APIs, CSP, local encryption and backup, optimistic concurrency, cross-tab state and dependency advisories. A separate read-only review checked the replacement auth, database and data-integrity paths. Historical audit and verification reports remain accessible at the baseline commit.

| Finding | Fix and evidence |
| --- | --- |
| Provider dependency and optional local authentication path | Removed Supabase auth, Supabase SQL and Upstash. The browser rejects local-only and inconsistent session responses. Hosted data and deep links use the single dedicated account and mandatory TOTP |
| Origin validation accepted forwarded host and matched only the host component | Matches the full server-configured HTTPS origin and denies cross-site mutations. No forwarded client host or IP is used as a trust signal |
| Loose server envelope structure and unbounded JSON reads | Size-capped streaming JSON parser and strict versioned envelope schema reject additional fields, oversize ciphertext and unsupported cryptographic parameters |
| Read-only legacy unlock could rewrite local ciphertext | Legacy unlock preserves the encrypted source. An explicit save or verified restore upgrades to v2. A v2 upload preserves the envelope and revision verbatim by field |
| A sibling-tab envelope could be treated as a confirmed server revision, and accepting a rekeyed envelope retained the old decryption material | Tab resolution keeps the confirmed server base and carries the selected key, salt and KDF settings forward. Cloud writes serialize and reject stale revisions. Browser commit guards also reject a revision cleared by another tab |
| An interrupted sync response could cause a new unrelated revision on retry | The client retries the persisted encrypted envelope, treats an exact committed match as success, and surfaces all other 409 responses as conflicts |
| Restore could leave the browser running the previous decrypted vault after the encrypted replacement committed | Install the verified local restore before reporting the result of the cloud write. Conflict and offline states preserve the encrypted browser copy |
| Dependency advisories included PostCSS, cross-spawn, brace-expansion and minimatch | Upgraded the lockfile to supported Next.js 16 and compatible React, ESLint and PostCSS dependencies. See current test and npm audit results in [VERIFICATION_REPORT.md](VERIFICATION_REPORT.md) |

## Remaining validation and risks

The separate Hostinger staging deployment must verify provider-specific routing, caches, TLS, runtime environment injection, DBA permissions, packet limits and the SSH owner workflow. Owner enrollment and DNS cutover are operations outside repository validation. A shared account-wide login limit can cause temporary lockouts during a sustained request flood. Database snapshots and browser copies have bounded retention. The server can only validate the envelope format and metadata it sees. End-to-end AES-GCM authentication and restorable backups depend on browser verification and access to the master password.

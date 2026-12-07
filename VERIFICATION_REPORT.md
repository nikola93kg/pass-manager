# Hostinger migration verification

## Local checks

| Check | Result |
| --- | --- |
| Lint and TypeScript | Passed on Node.js 22.23.5 |
| Production build | Passed on Next.js 16.5.1 using the Webpack production build and dynamic proxy |
| Unit and component suite | 44 tests passed across 8 files |
| MariaDB 10.11 integration suite | 5 tests passed against a disposable loopback schema. Covered repeatable migrations, checksum drift, MFA and token rotation, replay rejection, session expiry, rate limiting, concurrent CAS writes, stale retries, rollback and encrypted recovery snapshots |
| npm advisory check | Reported zero known vulnerabilities in the resolved lockfile at the time of verification |
| Owner commands | Completed interactive synthetic bootstrap and recovery. Applied generated SQL twice for migrations using the MariaDB CLI and verified recovery revoked a synthetic live session |
| Chrome production flow | Passed against a loopback HTTPS reverse proxy and real MariaDB with synthetic data. Verified secure host-only cookie flags, MFA gate, nonced production CSP, browser Argon2id WASM execution, encrypted vault creation and writes, a direct entry link gated by master-password unlock, and a two-tab conflict. Captured requests contained neither the synthetic master password nor the synthetic entry password |

The unit runner uses a deterministic Argon2 substitute for fast WebCrypto tests. The Chrome production check used the bundled Argon2id WebAssembly module. The HTTPS fixture used a local self-signed certificate.

## Hosted staging status

The branch is prepared for a separate staging deploy. Hostinger account connectivity and actual provider staging were unavailable in this session. The hPanel runtime, reverse proxy, production TLS chain, SQL user grants, provider limits and deployed backup rehearsal remain to be verified using [DEPLOYMENT.md](DEPLOYMENT.md). Owner enrollment uses a trusted interactive session. Keep production credentials, DNS, the Client Hub, the public site and the admin portal outside staging.

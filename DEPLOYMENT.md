# Deploy Pass Vault on Hostinger Business

Deploy the feature branch to a separate staging Node.js web app using an unused Hostinger temporary hostname and synthetic credentials. Production is planned for `vault.nmarkdesigns.com` after staging passes and the owner approves the deployment and any DNS change. The Client Hub and public website have separate hosting and identity boundaries.

## Database and runtime requirements

| Setting | Requirement |
| --- | --- |
| Runtime | Hostinger Business Node.js web app, Node.js 22.x, Next.js framework, repository root, build command `npm run build`, output `.next` |
| Database | Dedicated Hostinger MariaDB, baseline tested with 10.11, InnoDB and `utf8mb4`. Use a separate schema and separate user for each environment |
| Network | `DB_HOST=127.0.0.1` and `DB_PORT=3306` on Hostinger. Leave Remote MySQL access disabled for the SSH process below |
| Packet and storage | `max_allowed_packet` at least 16 MiB. Budget for an active envelope and ten snapshots up to about 5.6 MB each, plus indexes and backups |
| Database roles | Operator needs schema-scoped `CREATE, SELECT, INSERT, UPDATE, DELETE` and ability to create indexes and foreign keys defined by migrations. Runtime needs `SELECT, INSERT, UPDATE, DELETE` only. Use separate scoped users where hPanel supports it. If hPanel binds a single user to the database with DDL, record this as a staging exception and verify that it has no grants on other schemas |
| Limits | Four connections per Node.js process. Confirm concurrent connection and process limits in hPanel |
| UTC | SQL uses the database UTC clock for session expiry, rate windows and snapshot timestamps. Keep the Node.js host clock synchronized for TOTP |

Current hosting setup is documented in [Hostinger's Node.js deployment guide](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/) and [database connection guide](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/).

## Apply schema and enroll the administrator

Create a new database and user in hPanel. Copy the actual prefixed database and user names. Check grants and `SELECT VERSION(), @@max_allowed_packet, DATABASE();` using that database user. Generate a different 32-byte hexadecimal `VAULT_MFA_KEY` for each environment with `openssl rand -hex 32`. Set it through the hPanel runtime settings and the owner's private local `.env.local` for enrollment. Restrict the local file to the owner. Store an offline copy of the key separately from database backups.

On a trusted local terminal with Node.js 22 and dependencies installed, generate a MariaDB batch pinned to the exact `DB_NAME` in `.env.local`:

```sh
npm ci
mkdir -m 700 ~/pass-vault-owner
npm run db:migrate -- --sql ~/pass-vault-owner/pass-schema.sql
npm run db:admin -- bootstrap --sql ~/pass-vault-owner/pass-owner.sql
```

Choose a unique application password and confirm the TOTP enrollment with a live authenticator code in the owner terminal. Keep the enrollment terminal private, including any terminal recording and scrollback. The files refuse to overwrite existing files and are created with mode 0600. The owner file contains a password hash and encrypted TOTP seed. Keep both generated files outside the repository and web root.

Use the hPanel SSH credentials and verify the SSH host-key fingerprint against hPanel. Upload the two files with SCP/SFTP to a private directory outside the website. In the SSH session, run the available MariaDB client locally, with the selected dedicated database. The bare `--password` flag prompts for the DB password.

```sh
mariadb --host=127.0.0.1 --user=PREFIX_VAULT_OPERATOR --password PREFIX_VAULT_DB < pass-schema.sql
mariadb --host=127.0.0.1 --user=PREFIX_VAULT_OPERATOR --password PREFIX_VAULT_DB < pass-owner.sql
```

Stop if either command fails. Delete the owner SQL from both machines after verifying successful initialization. Use the command-line MariaDB client for the `DELIMITER` batch format and leave its default behavior of stopping on errors enabled. The schema batch is repeatable. The migration runner and the SSH batch both acquire a database-specific named lock and check the version ledger and SQL SHA-256 checksums. MariaDB commits DDL implicitly, so shipped migration statements use repeatable CREATE operations. Keep applied SQL files immutable.

For a local database or a verified private DB connection, use `npm run db:migrate` and `npm run db:admin -- bootstrap` directly. A non-loopback database connection requires a trusted TLS CA file and hostname verification. Hostinger documents that npm deployment commands are managed through hPanel. The SSH path uses its [MariaDB client workflow](https://www.hostinger.com/support/5822386-common-ssh-commands-at-hostinger/).

## Configure and deploy

1. Use a new staging Node.js web app on the existing Business plan. Point it to the feature branch or upload a Git archive of the reviewed commit. Disable production auto-deploy during preparation.
2. In the staging app's runtime variables, set the values from [.env.example](.env.example). Set `VAULT_APP_ORIGIN` to the exact external HTTPS origin, without a trailing slash. Set staging-only DB and MFA values. For the Hostinger loopback connection, leave `DB_TLS_CA_FILE` absent in hPanel. A nonempty value is read as a certificate file path. hPanel requires a value when adding a variable, so skip this optional key when transferring the template. Use hPanel runtime settings for production secrets.
3. Confirm that hPanel finishes the Next.js build and that the deployed app responds to `GET /api/health` with HTTP 200 after initialization. The endpoint returns a generic 503 when initialization or backend checks fail. Before the database has an administrator, one same-origin sign-in with intentionally synthetic credentials should return a generic 401 once the runtime can reach the database and its MFA key is configured. A 503 from this sign-in indicates a configuration or backend issue.
4. Verify staging with the checklist below. Keep staging and production databases, application passwords, MFA keys and enrollment seeds separate.

The app validates the full configured HTTPS Origin for mutations and ignores forwarded host/IP values for that decision. The proxy can forward to HTTP on loopback. Preserve the incoming browser `Origin` and `Sec-Fetch-Site` headers through the proxy. Do not cache app HTML, RSC responses, APIs or `Set-Cookie` responses.

## Existing vaults and rollback

1. In the existing trusted v2 deployment, reconcile pending edits. Export and verify encrypted backups using the original master password in an isolated browser profile. Export each old snapshot worth retaining. Preserve the legacy deployment and its database backup until cutover is accepted.
2. Start with an empty dedicated MariaDB vault. On the same production origin, the app detects an existing browser cache and offers an explicit encrypted upload with an offline export first. A v2 upload retains the envelope’s authenticated revision and entry IDs. To move across origins, use the verified encrypted backup restore UI. Restore produces a fresh v2 envelope in the browser under the existing key and retains entry IDs. Opening a legacy v1 backup leaves it intact until an explicit restore or save.
3. Verify entry count, a known stable entry link and a second browser. Keep the original encrypted export. Database backups contain active and recovery envelopes plus application authentication data. Store them encrypted and keep the MFA wrapping key separately. Test DB restore into an isolated schema. Revoke restored sessions before exposing the restored app and preserve the highest known valid encrypted revision.
4. For rollback, export all new or unsynced encrypted vaults first. Stop writes before switching back. Reconcile both copies manually in an isolated profile and guard against the old deployment overwriting newer data. Keep the new database for a verified recovery.

If the account password or authenticator is lost, the owner can use `npm run db:admin -- recover` on a private connection or generate `npm run db:admin -- recover --sql ./pass-owner-recovery.sql` for the SSH client. Recovery uses the existing account email, confirms a fresh code and replaces both authentication factors transactionally. It revokes all vault sessions and clears authentication attempt counters. Apply generated recovery SQL once and remove it afterward. The vault master password remains necessary to decrypt vault backups. Its recovery depends on access to a valid master password for at least one backup.

## Staging gates

- Verify the TLS chain, HTTP-to-HTTPS redirect, external Origin handling and SameSite=Strict, Secure, HttpOnly, host-only cookie flags with no Domain attribute.
- Verify the login, pending MFA, verified MFA, logout and absolute session expiry paths. Confirm a stale token, wrong/expired/reused TOTP, sibling Origin, and anonymous vault access are rejected.
- Inspect CSP on a production document, confirm framework script nonces, Argon2id WASM unlock and self-only connections. Confirm no public indexing or cross-origin framing.
- Create and unlock synthetic entries in two browser profiles. Save, force a stale write, keep each encrypted copy, resolve the collision, then repeat with two tabs in the same browser.
- Interrupt a save after the browser persists it. Reload and verify either the committed ciphertext or the unsynced local ciphertext survives. Download and restore both v1 and v2 fixtures and a cloud recovery snapshot.
- Open a known `/item/{vaultItemId}` from the intended Client Hub navigation pattern. Check login, TOTP and local master-password gates in a fresh browser. Confirm no secrets appear in URLs, API payloads or provider logs.
- Test a large synthetic envelope near the supported maximum and confirm the Hostinger reverse proxy, PHP-independent Node.js runtime and MariaDB limits permit it. Check app restarts and confirm limiter and session state remain in MariaDB.

## Production DNS and TLS gates

After approval and staging sign-off, provision the production app and dedicated DB. Inventory the existing vault subdomain routing and TLS, keep the previous rollback target and review only the proposed vault-subdomain change. Validate public resolution, HTTPS redirect, certificate SAN and chain, HSTS and no-store behavior. Remove staging-only users and artifacts from production inputs and repeat login, TOTP, unlock and encrypted backup checks with owner-controlled credentials.

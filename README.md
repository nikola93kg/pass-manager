# NMark Pass Vault v2

Single-administrator password vault for Hostinger Business with MariaDB, mandatory TOTP and browser-only encryption. Entry IDs and `/item/{vaultItemId}` links survive backup and restore.

The browser derives the vault key with Argon2id and encrypts credentials with AES-256-GCM. The server receives encrypted vault envelopes and manages independent application sign-in. Encrypted v1 and v2 backups remain restorable.

## Local setup

Use Node.js 22 and a dedicated MariaDB database. Copy `.env.example` to `.env.local`, set `VAULT_APP_ORIGIN=http://localhost:3000`, and configure database credentials and a random TOTP wrapping key. Run `npm ci`, `npm run db:migrate`, `npm run db:admin -- bootstrap`, and then `npm run dev`.

Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`. Run `npm run test:mariadb` with a disposable loopback database named `pass_vault_test` or `pass_vault_test_<suffix>`. The suite clears Pass Vault rows in that schema.

## Documentation

- [Hostinger deployment, owner bootstrap and recovery](DEPLOYMENT.md)
- [Architecture and sync invariants](ARCHITECTURE.md)
- [Security model](SECURITY.md)
- [Security review and fixes](AUDIT_REPORT.md)
- [Client Hub link contract](CLIENT_HUB_INTEGRATION.md)
- [Verification results](VERIFICATION_REPORT.md)

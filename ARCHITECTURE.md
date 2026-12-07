# NMark Pass Vault v2 architecture

The Next.js UI connects to its own API and a dedicated Hostinger MariaDB schema. The Client Hub links by stable vault entry ID. The browser uses the application password for account login, a TOTP code for session elevation, and a separate master password for local decryption. Each gate applies to a direct `/item/{id}` navigation.

## Encryption and backups

Version 1 uses Argon2id and AES-256-GCM and stays readable. Version 2 adds associated data covering the format, revision, KDF parameters, salt and IV. `updatedAt` and `updatedByDevice` are descriptive metadata; clients cannot use them as an ordering authority. Open legacy data without mutating it. Explicit save or verified restore produces v2 in the browser and preserves an encrypted copy before replacing an existing vault.

An envelope is the whole encrypted vault including entry IDs. The API validates a bounded JSON shape with no extra fields and two supported formats for recovery snapshots. Active sync requires v2. The server does not derive a vault key, verify the GCM tag, or decrypt backup contents. The browser verifies backup decryptability before restore. See [SECURITY.md](SECURITY.md).

## Revision and failure semantics

- The database serializes writers by locking the singleton owner row inside an InnoDB transaction. The transaction revalidates the MFA session, compares the stored revision to `expectedRevision`, and records the entire selected envelope atomically. Only a higher envelope revision is valid. Empty cloud state has revision zero.
- Stale requests return HTTP 409 and the winner's encrypted envelope. The client considers the write acknowledged if a stale retry observes the exact same cryptographic envelope and revision. Divergence stays visible and requires a user decision.
- The browser persists encrypted changes first and tracks a digest of the last confirmed cloud revision. Startup only fast-forwards a matching, clean local base. Two different envelopes at one revision are treated as a conflict. Server revisions and tab-local revisions are tracked independently.
- Web Locks serialize cooperating tabs' local commits where supported. The encrypted envelope is compared again immediately before each guarded overwrite. BroadcastChannel and storage events surface sibling updates, and logout or inactivity lock propagates between open tabs. Tested browsers still need a shared working origin storage. Browsers without Web Locks rely on the local revision check and MariaDB CAS for cloud writes.
- Snapshots have a bounded ten-entry cloud retention. Local recovery snapshots are also bounded by browser quota. Keep an independent encrypted backup before migration or a destructive local replacement.

## Persistence

Versioned SQL lives in `db/migrations/`. MariaDB holds one administrator row with a salted password hash and an encrypted TOTP seed, hashed bearer session tokens, persistent rate counters, encrypted envelopes and snapshots, and minimal timestamped security events. Drizzle handles typed vault reads. The driver executes parameterized locking and transactional writes directly. Migration and enrollment are operator commands; the HTTP app has no registration or enrollment route.

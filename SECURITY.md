# Pass Vault security model

## Server boundary

The application login uses a salted scrypt verifier (N=65536, r=8, p=2, 32-byte output). The owner creates the sole administrator and confirms TOTP in a trusted terminal. The seed is encrypted with AES-256-GCM using a 32-byte wrapping key configured only on the server. The owner recovery procedure replaces password and TOTP credentials together and revokes every session. See [DEPLOYMENT.md](DEPLOYMENT.md).

MariaDB stores SHA-256 hashes of 256-bit random session tokens. A five-minute pending session can verify TOTP. A successful verification consumes that session and its one-time step and issues a new eight-hour token in the same transaction. Cookies are host-only, HttpOnly, and SameSite=Strict, with Secure and the `__Host-` prefix for HTTPS. The loopback development cookie has a separate name.

Origin validation matches the full configured HTTPS origin. Forwarded headers do not set authentication, origin or rate limit identity. Every vault query requires MFA. An authenticated writer rechecks the session in the write transaction. The API returns generic errors on internal failures and marks responses private and no-store. Rate budgets persist in MariaDB and are account-wide. They allow 10 sign-ins and 10 TOTP challenges per 15 minutes, plus separate authenticated read/write limits. A sustained stream of login attempts can temporarily exhaust the shared login budget.

## Browser boundary

The master password is used only by browser code. Argon2id derives a non-extractable WebCrypto key. Vault records use AES-256-GCM with a random IV for each encryption and random salts on vault creation or password rotation. A v2 envelope authenticates its revision, cryptographic parameters, salt and IV as associated data. The browser validates bounds before running the KDF and verifies ciphertext authentication before unlocking or restoring.

The strict production CSP uses a per-request script nonce and permits WASM through `wasm-unsafe-eval`. Browser network connections are same-origin. Production security headers also restrict framing and referrers and require HTTPS. The app clears decrypted state on lock and makes a best-effort attempt to clear mutable buffers. JavaScript strings, browser memory, clipboard history, browser extensions and OS-level observation are outside this guarantee.

The hosting provider and operators who can change served JavaScript remain trusted to serve the reviewed application. A database-only exposure contains password verifiers, encrypted TOTP data, hashed session tokens, encrypted vaults and operation metadata. A compromised runtime can misuse application authentication and serve hostile code. The vault master password and an independent encrypted export are essential to recovery.

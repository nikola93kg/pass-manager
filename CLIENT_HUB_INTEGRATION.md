# NMark Client Hub integration

Client Hub can link to an entry using `https://vault.nmarkdesigns.com/item/{vaultItemId}`. Store only the vault entry's stable opaque ID with a Client Hub record. Use an ordinary top-level link. Pass Vault itself generates links on the current origin, so links copied on staging stay on staging.

A deep link opens the Pass Vault application. A fresh browser must sign in to Pass Vault, verify its authenticator and unlock the vault with its local master password before seeing an entry. An existing Pass Vault MFA session can satisfy the application sign-in steps. The master-password unlock remains local to that tab's vault state.

Keep the Client Hub, public site and admin portal separate. They do not share Pass Vault cookies, application users, database access, API credentials or master passwords. Do not append any credentials to the path, query, fragment or referrer. Entry IDs survive encrypted v2 uploads, verified imports and snapshot recovery.

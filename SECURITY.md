# Security and privacy

- Passwords are hashed with scrypt and a random salt. Password recovery uses a single-use recovery code shown at signup and rotated after reset.
- Sessions use random opaque tokens. Only token digests are stored server-side. Cookies are HTTP-only and SameSite Lax. Set `COOKIE_SECURE=true` on HTTPS deployments.
- API mutations validate request origins when provided. Parameterized SQL handles stored data. Account record access is scoped by the authenticated account. Endpoints have request limits and size caps.
- An invite link grants member access after sign-in and expires after 24 hours. Group reads and writes check membership. Owners issue invites.
- Group position sharing starts only after explicit consent and browser permission. It shares one current fix, expires after 15 minutes, and supports immediate revocation. Expired points are excluded from responses and purged on subsequent location updates.
- Account deletion removes account-owned rows via foreign keys and clears the account's local workspace on the acting browser. Copies already cached on another device remain under that device's local storage controls.
- Sign-in, signup, and password reset are audited. Application process logs do not contain passwords, recovery codes, or live locations by design. Restrict access to databases, filesystem backups, and operator tooling.
- Keep the app and its routing/model services behind the intended access controls. An HTTPS proxy, trusted registration policy, and a deployment-specific security review are needed before broad public rollout. The configurable administrator is selected by email, so provision and control that email’s RoadGPT account before enabling administration.

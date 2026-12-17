# Android signing (from version 4.2.0)

The keystore used for 4.0.0 and 4.1.0 (certificate SHA-256 `028ac31dc1188738ae0c8bbfd280c30eb65735c3c4a67a132df38b664ef0009b`)
was lost and cannot be recovered. Version 4.2.0 introduced a new permanent release key.
All future releases must be signed with it.

| Item | Value |
|---|---|
| Application ID | `org.amroniya.medicalcenter` (unchanged) |
| Keystore type | PKCS12, RSA 4096, SHA256withRSA, valid until 2056-12-08 |
| Alias | `amroniya-release` |
| Certificate | `CN=Al Amroniya Medical Center, OU=Android release, O=Al Amroniya Medical Center academic project, C=IQ` |
| Certificate SHA-256 | `7c1aa97960ea6c3849c08312df3e122a44998fe47853e499969a572da20a281e` |

Consequence: a phone with 4.0.0 or 4.1.0 installed must uninstall it before installing 4.2.0,
because Android refuses an update signed with a different certificate.

The keystore and its password are **never** committed. The owner keeps an offline backup.
GitHub Actions reads them from three repository secrets:

- `AMRONIYA_KEYSTORE_BASE64` — the `.p12` file encoded as base64 on one line
- `AMRONIYA_STORE_PASSWORD` — the keystore password (also the key password)
- `AMRONIYA_KEY_ALIAS` — `amroniya-release`

`.github/workflows/android.yml` refuses to build a `v*` release tag without these secrets, and fails
any build whose signer certificate differs from the SHA-256 above. Without the secrets, branch builds
are signed with a one-off key and named `*-academic-demo.apk`; they are test artifacts only.

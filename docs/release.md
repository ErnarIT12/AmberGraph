# Releasing Amber

Releases are built by `.github/workflows/release.yml` and published as a GitHub draft pre-release.

## Cut a release

1. Bump the version to `X.Y.Z` in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`. Run a build or `cargo check` so `Cargo.lock` updates.
2. Run `pnpm check`, merge to `main` through a PR.
3. Tag and push: `git tag vX.Y.Z && git push origin vX.Y.Z`.
4. The workflow builds Linux (deb, AppImage, rpm), Windows (msi, NSIS) and macOS (aarch64 and x86_64 dmg/app) and attaches them to a draft release.
5. Review the draft, test an installer, then publish.

The workflow first checks that the tag (without `v`) equals the version in `tauri.conf.json`, `package.json` and `Cargo.toml`, and fails on mismatch. It then creates one draft pre-release that all platform jobs upload to.

## Unsigned builds

Builds are not signed or notarized yet. Users will see:

- **macOS** (Gatekeeper, "unidentified developer" or "damaged"): right-click the app, choose Open, confirm. Or run `xattr -dr com.apple.quarantine /Applications/Amber.app`.
- **Windows** (SmartScreen): click "More info", then "Run anyway".
- **Linux**: no warning.

## Signing later

**macOS** (Apple Developer Program, Developer ID Application certificate plus notarization). Add repository secrets and uncomment the matching `env` lines in `release.yml`:
`APPLE_CERTIFICATE` (base64 .p12), `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` (app-specific password), `APPLE_TEAM_ID`.

**Windows**: buy an OV or EV code-signing certificate and set `bundle.windows.certificateThumbprint` (plus import the certificate in the workflow), or use Azure Trusted Signing through a custom `signCommand`. No signing config is in `tauri.conf.json` yet.

**Updater** (optional, only if added): generate keys with `pnpm tauri signer generate` and set `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Keep the private key out of the repo.

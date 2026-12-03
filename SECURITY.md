# Security policy

## Supported versions

Only the latest release receives security fixes.

## Reporting a vulnerability

Please report vulnerabilities privately with GitHub's "Report a vulnerability" button on the [Security tab](https://github.com/ErnarIT12/AmberGraph/security/advisories/new) of this repository. Do not open a public issue for security problems.

## What Amber stores

- API keys live in the OS keychain, never in files, logs or settings.
- Notes and the index stay on your device, as plain Markdown in your vault.
- Requests go only to the AI provider you chose. A chat sends the passages it needs, the conversation, and your goal and progress; finding concepts sends the whole source, after you confirm it. With a local model, all of this stays on the device.

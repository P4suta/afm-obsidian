# Security policy

## Reporting a vulnerability

If you discover a security vulnerability in afm-obsidian — an XSS in
the rendered preview, a sandbox escape via the WebView bridge, an
unsafe `eval` path, or anything with exploitative potential — **do not
open a public issue**. Instead:

1. Preferred: open a private report via
   [GitHub Security Advisories](https://github.com/P4suta/afm-obsidian/security/advisories/new).
2. Alternative: email the maintainer at
   `42543015+P4suta@users.noreply.github.com` with the subject
   `[afm-obsidian security] <short summary>`.

Please include:

- The shortest input or reproduction steps that trigger the issue.
- The afm-obsidian version, the Obsidian app version, and OS.
- Whether the issue is reachable via untrusted vault content.

## Response expectations

- We acknowledge reports within **7 days**.
- Triage, patch, and coordinated disclosure typically complete within
  **30–60 days** for high-severity issues, faster for critical ones.

## Scope

In scope:
- HTML-escape bypass in the rendered preview pane.
- Plugin-process privilege escalation reachable from vault content.
- Exfiltration of vault file contents through unintended IPC channels.

Out of scope:
- Vulnerabilities in afm itself — please report those at
  <https://github.com/P4suta/afm/security/advisories/new>.
- Vulnerabilities in Obsidian itself — report to Obsidian's
  team via their published channel.

## Supported versions

afm-obsidian is pre-1.0. Only the `main` branch is supported.

| Version | Supported |
|---|---|
| main  | ✅ |
| <1.0  | ❌ (use main) |

# Security Policy

## Reporting a vulnerability

Report security issues privately through GitHub Security Advisories:

https://github.com/RetxMoodz/open-ghost/security/advisories/new

Include:

- a short description of the issue,
- reproduction steps on Windows x64 (or Linux where relevant),
- the version from `app/VERSION`.

Do not open a public issue for exploitable findings, and do not include
secrets or personal data in the report.

## Scope

In scope: the desktop shell, preload bridge, renderer bundle, reset engine,
egress bridge, build and patch scripts, installer scripts, and shipped
dependencies and configuration.

## Not shipped

This repository contains no signing keys, no license-server code, no license
database, and no customer records. If you find any of those in the tree, treat
it as a security bug and report it immediately.

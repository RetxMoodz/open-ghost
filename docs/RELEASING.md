# Releasing

How to publish this repository and its binaries to GitHub.

## What goes where

| Content | Where | Why |
| --- | --- | --- |
| `README.md`, `LICENSE`, `docs/`, `scripts/`, `installer/`, `src/`, `packaging/`, `launcher/` | Git repository | Text source, clean diffs, every file under 100 MB |
| `app/` | GitHub Release asset (inside the portable zip) | Contains `electron.exe` (~235 MB), `opencode-cli.exe` (~258 MB) and `freebuff.exe` (~127 MB), over GitHub's 100 MB per-file limit |
| `release/openghost-setup.exe` | GitHub Release asset | Installer (~300 MB) |
| `release/openghost-2027.2.21.21-v2-beta-win-x64.zip` | GitHub Release asset | Portable runtime |
| `release/SHA256SUMS.txt` | Git repository and Release asset | Lets users verify downloads |

`app/` and `release/*.zip|*.exe` are listed in `.gitignore`.

## Publishing a release

```powershell
# From a clean repository at the release commit
git tag -a v2027.2.21.21-v2-beta -m "Open Ghost 2027.2.21.21-v2-beta"
git push origin main --tags

gh release create v2027.2.21.21-v2-beta `
  release\openghost-setup.exe `
  release\openghost-2027.2.21.21-v2-beta-win-x64.zip `
  release\SHA256SUMS.txt `
  --title "Open Ghost 2027.2.21.21-v2-beta" `
  --notes "Open Ghost desktop workspace for Windows x64."
```

Without `gh`: open the repository on GitHub, go to **Releases**, choose
**Draft a new release**, select the tag, and attach the three files from
`release/`.

Use **Releases**, not the repository file uploader: the web uploader rejects
files above 25 MB and the repository rejects files above 100 MB.

## Release checklist

- [ ] `scripts\build.ps1` completed cleanly (staging, patch, launcher, verify,
      installer, archive)
- [ ] `release\SHA256SUMS.txt` updated with the new hashes
- [ ] Launch test from an isolated directory passes (`app\openghost.exe` opens
      without an activation prompt)
- [ ] `node scripts\apply-openghost-patch.mjs src\desktop --check` passes
- [ ] `node scripts\check-repo.mjs` passes
- [ ] `node scripts\test-egress-bridge.mjs` passes
- [ ] `node scripts\test-service-shim.mjs` passes
- [ ] No `private.pem`, `licenses.json`, or license-server files in the tree
- [ ] Version in `app\VERSION`, `CHANGELOG.md`, `CITATION.cff`,
      `installer\openghost.iss` and release artifact names agree
- [ ] `release\openghost-setup.exe` and `app\openghost.exe` are signed when a
      certificate is configured (see [CODE-SIGNING.md](CODE-SIGNING.md))

## Version bumps

1. Edit `app\VERSION` and `src\desktop\package.json` if its manifest version is
   part of the release.
2. Update `CHANGELOG.md`, `CITATION.cff`, `installer\openghost.iss`
   (`MyAppVersion`), the release artifact names in this document and the
   README download table, and `docs/`.
3. Re-run `scripts\build.ps1`.
4. Commit, tag, and publish the release.

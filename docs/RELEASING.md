# Releasing

Everything is built locally; GitHub Actions stays off ([CI.md](CI.md)). A release and the web app come from the same clean commit on `main`.

```sh
npm run build && npm run verify:packages
BW_CAD_MAC_UNIVERSAL=1 BW_CAD_MAC_BUILD_NUMBER=<n> node scripts/build-macos.mjs && npm run mac:verify
node scripts/release-assets.mjs        # artifacts/release/: disk image, web app, SDK packages, checksums
npm run deploy:pages                   # https://crispstrobe.github.io/CrispCAD/
git tag -a v<version> -m "CrispCAD <version>" && git push origin v<version>
gh release create v<version> artifacts/release/* --title "CrispCAD <version>" --notes-file <notes>
```

- **Mac**: `release-assets.mjs` signs with a Developer ID and has Apple notarize the app when its `BW_CAD_MAC_…` and `BW_CAD_NOTARY_…`
  variables are set (listed at its top). Check the result with `spctl -a -vv` and `xcrun stapler validate`.
- **iPad**: TestFlight, [IPAD.md](IPAD.md). An App Store build cannot be installed from a file, so none is attached.
- **CrispWright** takes the SDK of the same commit, see [INTEGRATION.md](INTEGRATION.md#keeping-standalone-and-brickwright-synchronized).
- Windows and Linux have no app of their own; there CrispCAD runs in the browser, also offline.

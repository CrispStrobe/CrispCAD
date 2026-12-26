# Standalone iPad host

The native app wraps the same standalone production host. The reusable editor
packages have no Capacitor dependency. The app host supplies the native share
sheet for .bcad, STL and 3MF files; its Open picker is the native document picker.
Web assets and WASM are bundled, so the native app does not use a service worker.

```sh
npm ci
npm run ipad:sync
npm run ipad:open
```

For a signed device build on the existing Brickwright build Mac:

```sh
BW_CAD_BUILD_NUMBER=1 npm run ipad:archive
```

The archive is made unsigned; `codesign` then signs it with the shared Distribution
identity, taken from `~/Library/Keychains/brickwright-build.keychain-db` alone
(`--keychain`). The login keychain is never used, and the keychain search list
stays as it is. `BW_CAD_SIGNING_KEYCHAIN` names another keychain. No certificate
is created or revoked. Raise `BW_CAD_BUILD_NUMBER` with each delivery (build 37
went to the iPad on 2026-12-24).

- Bundle ID: com.crispstrobe.brickwrightcad
- Team: N9XSJ4M3GT
- Ad hoc profile: Brickwright CAD iPad AdHoc
- Archive: apps/ipad/build/CrispCAD.xcarchive
- Signed IPA: apps/ipad/build/adhoc/App.ipa

The profile must already be installed on the build Mac and include the target
iPad. It is issued against canonical certificate L9PHHNLY9Y; do not create a new
certificate. Ad hoc signing needs no App Store app record, and the archive script
does not upload to Apple. It is not an unrestricted sideloading IPA: only listed
devices may install it, until the profile expires.

```sh
xcrun devicectl list devices
npm run ipad:install -- '<paired device identifier>'
```

The install script extracts to a fresh temporary directory, verifies the sealed
resources, installs and launches, then removes only that temporary extraction.
Never extract a new IPA over an older app directory: obsolete hashed assets
would remain and invalidate the signature.

Projects autosave in this app's local WebKit storage, separately from Layerling
and CrispWright. Export .bcad files for portable editable projects and backups.
Removing the app or clearing its data removes local projects. Export buffers
are base64-encoded for the native bridge, so large-file behavior needs testing
on the physical iPad. Native safe-area constraints keep the editor clear of the
status bar/home indicator; ordinary viewport resizing handles orientation.

## TestFlight

`npm run ipad:sync && BW_CAD_BUILD_NUMBER=<n> node scripts/archive-ipad.mjs store` signs with the profile
"Brickwright CAD AppStore" (from the same keychain) and writes `apps/ipad/build/store/App.ipa`. The App Store
Connect record is app 6852012876 (CrispCAD, since 2026-12-25; the bundle ID keeps the old name for good).
Then validate and upload with `xcrun altool` and the API key, as in the owner's App Store notes. The upload needs
the record's numeric app ID, and each upload a new build number. Build 40 was
the first, 48 (`9040910e`, version 0.2.0: soft shadows only where they are quick, the menu Sheets and surfaces) the latest; 47 (`3c52f8e2`: `.gcode.3mf` for Bambu Lab printers, their serial number read by itself, Kiri:Moto presets repaired), 46 (`a11ab522`) brought domes and split faces, 45 (`023002ee`) brought moving holes, replacing faces and the hole table, 44 (`906f6c36`) brought sending to Bambu Lab printers, 43 (`54b89e08`) is release 0.1.0. The internal group "Internal Testers" gets every new build by itself once Apple has processed it.

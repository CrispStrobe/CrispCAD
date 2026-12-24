// Builds the iPad app and signs it for the devices of the ad hoc profile, or with `store` as argument for TestFlight and the App Store. The archive is made unsigned; codesign then takes the
// identity from the Brickwright keychain alone, named on its command line. Neither the login keychain nor the user's keychain
// search list is used or changed (`xcodebuild -exportArchive` would search the whole list).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const TEAM = 'N9XSJ4M3GT', BUNDLE = 'com.crispstrobe.brickwrightcad', store = process.argv[2] === 'store', PROFILE = store ? 'Brickwright CAD AppStore' : 'Brickwright CAD iPad AdHoc', IDENTITY = '56D3B7D782F2CEF0BBEFEEE30D98C6BA0F31C632';
const keychain = resolve(process.env.BW_CAD_SIGNING_KEYCHAIN ?? join(homedir(), 'Library/Keychains/brickwright-build.keychain-db'));
if (/(^|\/)login\.keychain/.test(keychain)) throw new Error('The login keychain is not used for signing');
if (!existsSync(keychain)) throw new Error('Brickwright signing keychain is missing');
const run = (command, args, options = {}) => {
  const r = spawnSync(command, args, { env: { ...process.env, PATH: `/usr/bin:${process.env.PATH ?? ''}` }, stdio: 'inherit', ...options });
  if (r.error) throw r.error; if (r.status !== 0) throw new Error(`${command} failed (${r.status}): ${r.stderr ?? ''}`); return r.stdout;
};
const profiles = ['Library/MobileDevice/Provisioning Profiles', 'Library/Developer/Xcode/UserData/Provisioning Profiles'].map(path => join(homedir(), path)).filter(existsSync)
  .flatMap(folder => readdirSync(folder).filter(name => name.endsWith('.mobileprovision')).map(name => join(folder, name)));
// A profile is a signed property list; its text stands in the file as it is.
const profile = profiles.find(path => { const text = readFileSync(path, 'latin1'), end = Date.parse(/<key>ExpirationDate<\/key>\s*<date>([^<]+)/.exec(text)?.[1] ?? ''); return text.includes(`<string>${PROFILE}</string>`) && text.includes(`${TEAM}.${BUNDLE}`) && end > Date.now(); });
if (!profile) throw new Error(`No valid provisioning profile "${PROFILE}" is installed`);

const version = JSON.parse(readFileSync('package.json', 'utf8')).version, archive = 'apps/ipad/build/CrispCAD.xcarchive';
run('xcodebuild', ['-project', 'apps/ipad/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Release', '-sdk', 'iphoneos', '-destination', 'generic/platform=iOS', '-derivedDataPath', 'apps/ipad/build/device', '-archivePath', archive, 'CODE_SIGNING_ALLOWED=NO', 'CODE_SIGNING_REQUIRED=NO', `MARKETING_VERSION=${version}`, `CURRENT_PROJECT_VERSION=${process.env.BW_CAD_BUILD_NUMBER ?? '1'}`, 'archive']);

const staging = mkdtempSync(resolve('apps/ipad/build/sign-'));
try {
  const app = join(staging, 'Payload/App.app'), entitlements = join(staging, 'entitlements.plist'), out = resolve(`apps/ipad/build/${store ? 'store' : 'adhoc'}/App.ipa`);
  mkdirSync(join(staging, 'Payload')); run('ditto', [`${archive}/Products/Applications/App.app`, app]);
  cpSync(profile, join(app, 'embedded.mobileprovision'));
  writeFileSync(entitlements, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>application-identifier</key><string>${TEAM}.${BUNDLE}</string><key>com.apple.developer.team-identifier</key><string>${TEAM}</string><key>get-task-allow</key><false/>${store ? '<key>beta-reports-active</key><true/>' : ''}</dict></plist>\n`);
  const sign = (path, ...more) => run('codesign', ['-f', '-s', IDENTITY, '--keychain', keychain, '--timestamp=none', ...more, path]);
  for (const name of readdirSync(join(app, 'Frameworks'))) sign(join(app, 'Frameworks', name));
  sign(app, '--entitlements', entitlements, '--generate-entitlement-der'); run('codesign', ['--verify', '--deep', '--strict', app]);
  mkdirSync(dirname(out), { recursive: true }); rmSync(out, { force: true });
  run('ditto', ['-c', '-k', '--keepParent', join(staging, 'Payload'), out]); console.log(`Signed: ${out}`);
} finally { rmSync(staging, { recursive: true, force: true }); }

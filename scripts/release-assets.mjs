// SPDX-License-Identifier: BSD-3-Clause
// The files of a release, from what is already built: the Mac app as a disk image, the web app and the SDK packages as zips,
// and their checksums, in artifacts/release/. Build first, on a clean checkout of the commit to release (docs/RELEASING.md):
//   npm run build && npm run verify:packages && BW_CAD_MAC_UNIVERSAL=1 node scripts/build-macos.mjs
// BW_CAD_MAC_IDENTITY (SHA-1) and BW_CAD_MAC_KEYCHAIN (a keychain file) sign the app for other Macs; BW_CAD_NOTARY_KEY (a .p8
// file), BW_CAD_NOTARY_KEY_ID and BW_CAD_NOTARY_ISSUER have Apple notarize it. Without them the app is signed for this Mac only.
import {cp,mkdir,mkdtemp,readFile,readdir,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const run=(command,args,options={})=>execFileSync(command,args,{stdio:'inherit',...options}),env=process.env;
const {version}=JSON.parse(await readFile('package.json','utf8')),out=resolve('artifacts/release'),scratch=await mkdtemp(join(tmpdir(),'crispcad-release-'));
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
try{
 const web=join(scratch,`CrispCAD-${version}-web`);
 await cp('dist',web,{recursive:true,filter:source=>!/^dist\/(packages|brickwright-sdk)(\/|$)/.test(source)&&!source.endsWith('.map')});
 for(const file of ['LICENSE','THIRD-PARTY-NOTICES.md'])await cp(file,join(web,file));
 run('zip',['-qr',join(out,`CrispCAD-${version}-web.zip`),`CrispCAD-${version}-web`],{cwd:scratch});
 const sdk=join(scratch,`crispcad-sdk-${version}`);await cp('dist/packages',sdk,{recursive:true});await cp('LICENSE',join(sdk,'LICENSE'));await cp('THIRD-PARTY-NOTICES.md',join(sdk,'THIRD-PARTY-NOTICES.md'));
 run('zip',['-qr',join(out,`crispcad-sdk-${version}.zip`),`crispcad-sdk-${version}`],{cwd:scratch});
 if(process.platform==='darwin'){
  const image=join(scratch,'image'),app=join(image,'CrispCAD.app'),dmg=join(out,`CrispCAD-${version}-macos.dmg`),identity=env.BW_CAD_MAC_IDENTITY,keychain=env.BW_CAD_MAC_KEYCHAIN?['--keychain',env.BW_CAD_MAC_KEYCHAIN]:[];
  await mkdir(image);run('ditto',['apps/macos/build/CrispCAD.app',app]);await symlink('/Applications',join(image,'Applications'));
  const notarize=file=>run('xcrun',['notarytool','submit',file,'--key',env.BW_CAD_NOTARY_KEY,'--key-id',env.BW_CAD_NOTARY_KEY_ID,'--issuer',env.BW_CAD_NOTARY_ISSUER,'--wait']);
  if(identity)run('codesign',['--force','--options','runtime','--timestamp','--sign',identity,...keychain,app]);
  run('codesign',['--verify','--deep','--strict',app]);
  if(identity&&env.BW_CAD_NOTARY_KEY){const zip=join(scratch,'app.zip');run('ditto',['-c','-k','--keepParent',app,zip]);notarize(zip);run('xcrun',['stapler','staple',app]);}
  run('hdiutil',['create','-quiet','-volname','CrispCAD','-srcfolder',image,'-format','UDZO',dmg]);
  if(identity){run('codesign',['--timestamp','--sign',identity,...keychain,dmg]);if(env.BW_CAD_NOTARY_KEY){notarize(dmg);run('xcrun',['stapler','staple',dmg]);}}
 }
 const sums=[];for(const name of (await readdir(out)).sort())sums.push(`${createHash('sha256').update(await readFile(join(out,name))).digest('hex')}  ${name}`);
 await writeFile(join(out,'SHA256SUMS.txt'),sums.join('\n')+'\n');console.log(sums.join('\n'));
}finally{await rm(scratch,{recursive:true,force:true});}

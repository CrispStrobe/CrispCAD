// SPDX-License-Identifier: BSD-3-Clause
// The kernel lab catalog bundles (library/kcad-catalog, scripts/build-kcad-catalog.mjs) as lazily fetched files.
// `brickwright:kcad-catalog` exports the URL of the catalog and of each kit bundle and sprite; nothing is
// fetched until the model library asks. Builds emit each file once under kcad-catalog/ with a content hash in
// its name; the dev server serves them from the library folder.
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const moduleId='brickwright:kcad-catalog',root=fileURLToPath(new URL('../library/kcad-catalog/',import.meta.url)),base='/__kcad-catalog/';
const names=()=>existsSync(root)?['catalog.json.gz',...['kits','thumbs'].flatMap(dir=>existsSync(join(root,dir))?readdirSync(join(root,dir)).sort().map(name=>`${dir}/${name}`):[])]:[];

export function kcadCatalogAssets(){
 let build=false;
 return {
  name:'brickwright-kcad-catalog',
  configResolved(config){build=config.command==='build';},
  configureServer(server){
   server.middlewares.use((req,res,next)=>{
    const path=req.url?.split('?')[0];
    if(!path?.startsWith(base))return next();
    const name=decodeURIComponent(path.slice(base.length));
    if(!names().includes(name))return next();
    res.setHeader('Content-Type',name.endsWith('.webp')?'image/webp':'application/octet-stream');
    res.end(readFileSync(join(root,name)));
   });
  },
  resolveId(id){return id===moduleId?'\0'+id:null;},
  load(id){
   if(id!=='\0'+moduleId)return null;
   const entries=names().map(name=>{
    const file=join(root,name);this.addWatchFile(file);
    if(!build)return `${JSON.stringify(name)}:${JSON.stringify(base+name)}`;
    const source=readFileSync(file),hash=createHash('sha256').update(source).digest('hex').slice(0,12);
    const ref=this.emitFile({type:'asset',fileName:`kcad-catalog/${name.replace(/(\.[a-z.]+)$/,`-${hash}$1`)}`,source});
    return `${JSON.stringify(name)}:import.meta.ROLLUP_FILE_URL_${ref}`;
   });
   return `export default {${entries.join(',')}};`;
  },
 };
}

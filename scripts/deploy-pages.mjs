// SPDX-License-Identifier: BSD-3-Clause
// Puts the built web app (`npm run build`) on GitHub Pages: one commit on the branch `gh-pages`, which holds nothing else, so
// the repository does not grow with every deployment. `--dry-run` makes the commit without pushing it.
import {cp,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const git=(args,cwd)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim(),dry=process.argv.includes('--dry-run');
if(git(['status','--porcelain']))throw Error('Commit first: a deployment names the commit it was built from.');
const commit=git(['rev-parse','HEAD']),remote=git(['remote','get-url','origin']),site=await mkdtemp(join(tmpdir(),'crispcad-pages-'));
try{
 await cp('dist',site,{recursive:true,filter:source=>!/^dist\/(packages|brickwright-sdk)(\/|$)/.test(source)&&!source.endsWith('.map')});
 // Pages would otherwise leave out files whose names begin with an underscore.
 await writeFile(join(site,'.nojekyll'),'');for(const file of ['LICENSE','THIRD-PARTY-NOTICES.md'])await cp(resolve(file),join(site,file));
 git(['init','-q','-b','gh-pages'],site);for(const key of ['user.name','user.email'])git(['config',key,git(['config',key])],site);
 git(['add','-A'],site);git(['commit','-q','-m',`Deploy ${commit}`],site);
 if(!dry)execFileSync('git',['push','-q','--force',remote,'gh-pages'],{cwd:site,stdio:'inherit'});
 console.log(`${dry?'Made':'Deployed'} ${git(['ls-files'],site).split('\n').length} files of ${commit.slice(0,8)}`);
}finally{await rm(site,{recursive:true,force:true});}

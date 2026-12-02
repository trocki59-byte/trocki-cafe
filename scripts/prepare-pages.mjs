// Keep the repository root and the Actions artifact identical. GitHub Pages
// may be configured either for Actions or for the main branch root.
import {cpSync,existsSync,renameSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist');
renameSync(resolve(dist,'app.html'),resolve(dist,'index.html'));
const fingerprint=createHash('sha256');
for(const file of ['sw.js','offline.html','icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch-icon.png'])fingerprint.update(readFileSync(resolve(dist,file)));
const version=fingerprint.digest('hex').slice(0,16);
writeFileSync(resolve(dist,'sw.js'),readFileSync(resolve(dist,'sw.js'),'utf8').replaceAll('__PWA_VERSION__',version));
for(const name of ['index.html','assets','images','app-icon.png','setup.sql','.nojekyll','manifest.webmanifest','sw.js','offline.html','icons']){
 const from=resolve(dist,name);if(!existsSync(from))throw Error(`Missing built file: ${name}`);
 const to=resolve(root,name);
 if(['assets','images','icons'].includes(name))rmSync(to,{recursive:true,force:true});
 cpSync(from,to,{recursive:true});
}

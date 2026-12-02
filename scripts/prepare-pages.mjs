// Keep the repository root and the Actions artifact identical. GitHub Pages
// may be configured either for Actions or for the main branch root.
import {cpSync,existsSync,mkdirSync,renameSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist');
renameSync(resolve(dist,'app.html'),resolve(dist,'index.html'));
for(const name of ['index.html','assets','images','app-icon.png','setup.sql','.nojekyll']){
 const from=resolve(dist,name);if(!existsSync(from))throw Error(`Missing built file: ${name}`);
 const to=resolve(root,name);
 if(['assets','images'].includes(name))rmSync(to,{recursive:true,force:true});
 cpSync(from,to,{recursive:true});
}

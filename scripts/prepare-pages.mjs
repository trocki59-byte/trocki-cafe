// Keep the repository root and the Actions artifact identical. GitHub Pages
// may be configured either for Actions or for the main branch root.
import {cpSync,existsSync,mkdirSync,renameSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
const root=fileURLToPath(new URL('../',import.meta.url));
const dist=resolve(root,'dist');
renameSync(resolve(dist,'app.html'),resolve(dist,'index.html'));
const entry=resolve(dist,'index.html');
const businessDir=resolve(dist,'isletme');
mkdirSync(businessDir,{recursive:true});
const businessEntry=readFileSync(entry,'utf8')
 .replace('<head>','<head><base href="../">')
 .replace('name="apple-mobile-web-app-title" content="Troçki-Cafe"','name="apple-mobile-web-app-title" content="Troçki Kafe İşletme"')
 .replace('href="./manifest.webmanifest"','href="./isletme/manifest.webmanifest"')
 .replace('<title>Troçki-Cafe · Kafe Yönetimi</title>','<title>Troçki Kafe · İşletme</title>');
if(!businessEntry.includes('./isletme/manifest.webmanifest'))throw Error('Missing business manifest link');
writeFileSync(resolve(businessDir,'index.html'),businessEntry);
const manifest=JSON.parse(readFileSync(resolve(dist,'manifest.webmanifest'),'utf8'));
manifest.name='Troçki Kafe · İşletme';manifest.short_name='Kafe İşletme';
manifest.id='./';manifest.start_url='./?source=pwa';manifest.scope='./';
manifest.icons=manifest.icons.map(icon=>({...icon,src:'../'+icon.src}));
writeFileSync(resolve(businessDir,'manifest.webmanifest'),JSON.stringify(manifest,null,2));
const guestDir=resolve(businessDir,'musteri');
mkdirSync(guestDir,{recursive:true});
writeFileSync(resolve(guestDir,'index.html'),businessEntry
 .replace('href="../"','href="../../"')
 .replace('rel="manifest" href="./isletme/manifest.webmanifest"','data-customer-manifest href="./isletme/musteri/manifest.webmanifest"')
 .replaceAll('Troçki Kafe · İşletme','Troçki Kafe · Masa Menüsü')
 .replace('Troçki Kafe İşletme','Troçki Kafe Menü'));
const guestManifest={...manifest,name:'Troçki Kafe · Masa Menüsü',short_name:'Kafe Menü',id:'./',scope:'./',start_url:'./',icons:manifest.icons.map(icon=>({...icon,src:'../'+icon.src}))};
writeFileSync(resolve(guestDir,'manifest.webmanifest'),JSON.stringify(guestManifest,null,2));

const fingerprint=createHash('sha256');
for(const file of ['sw.js','offline.html','icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch-icon.png'])fingerprint.update(readFileSync(resolve(dist,file)));
const version=fingerprint.digest('hex').slice(0,16);
writeFileSync(resolve(dist,'sw.js'),readFileSync(resolve(dist,'sw.js'),'utf8').replaceAll('__PWA_VERSION__',version));
for(const name of ['index.html','assets','images','app-icon.png','setup.sql','.nojekyll','manifest.webmanifest','sw.js','offline.html','icons','isletme']){
 const from=resolve(dist,name);if(!existsSync(from))throw Error(`Missing built file: ${name}`);
 const to=resolve(root,name);
 if(['assets','images','icons'].includes(name))rmSync(to,{recursive:true,force:true});
 cpSync(from,to,{recursive:true});
}

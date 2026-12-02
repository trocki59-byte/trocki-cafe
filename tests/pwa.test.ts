import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=(path:string)=>readFileSync(new URL('../'+path,import.meta.url));
test('kurulum manifesti alt dizinde çalışır ve gerçek PNG simgeleri içerir',()=>{
 const manifest=JSON.parse(read('public/manifest.webmanifest').toString());
 assert.equal(manifest.display,'standalone');assert.equal(manifest.scope,'./');assert.equal(manifest.id,'./');
 assert.equal(new URL(manifest.start_url,'https://example.test/cafe/manifest.webmanifest').pathname,'/cafe/');
 for(const size of [192,512]){const icon=manifest.icons.find((i:any)=>i.sizes===`${size}x${size}`&&i.purpose==='any');assert.ok(icon);const png=read('public/'+icon.src);assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);}
 assert.ok(manifest.icons.some((i:any)=>i.purpose==='maskable'));
 for(const name of ['manifest.webmanifest','sw.js','offline.html','icons/icon-192.png','icons/icon-512.png'])assert.ok(read(name).length>0);
 assert.ok(!read('sw.js').toString().includes('__PWA_VERSION__'));
 assert.match(read('index.html').toString(),/rel="manifest" href="\.\/manifest.webmanifest"/);
});
function worker(){
 const handlers:Record<string,(event:any)=>void>={};const saved:string[]=[];
 const offline=new Response('<h1>Bağlantı yok</h1>');
 runInNewContext(read('public/sw.js').toString(),{
  self:{registration:{scope:'https://example.test/cafe/'},addEventListener:(name:string,fn:(e:any)=>void)=>{handlers[name]=fn;},clients:{claim:async()=>{}}},
  URL,Request,Response,
  caches:{open:async()=>({addAll:async(reqs:Request[])=>{saved.push(...reqs.map(r=>r.url));}}),match:async()=>offline.clone(),keys:async()=>[],delete:async()=>true},
  fetch:async()=>{throw Error('offline');},
 });return {handlers,saved};
}
test('servis çalışanı Supabase ve ödeme isteklerine dokunmaz',()=>{
 const {handlers}=worker();let intercepted=false;
 for(const request of [{url:'https://project.supabase.co/rest/v1/rpc/cafe_snapshot',method:'GET',mode:'cors'},{url:'https://project.supabase.co/rest/v1/rpc/cafe_action',method:'POST',mode:'cors'},{url:'https://example.test/cafe/assets/app.js',method:'GET',mode:'cors'}])handlers.fetch({request,respondWith:()=>{intercepted=true;}});
 assert.equal(intercepted,false);
});
test('çevrimdışı açılış bilgi sayfasına döner; kurulum önbelleğinde API yoktur',async()=>{
 const {handlers,saved}=worker();let installation:Promise<void>|undefined;handlers.install({waitUntil:(p:Promise<void>)=>{installation=p;}});await installation;
 assert.ok(saved.length>=3);assert.ok(saved.every(url=>url.startsWith('https://example.test/cafe/')&&!url.includes('supabase')));
 let response:Promise<Response>|undefined;handlers.fetch({request:{url:'https://example.test/cafe/',method:'GET',mode:'navigate'},respondWith:(p:Promise<Response>)=>{response=p;}});
 assert.ok(response);assert.match(await (await response).text(),/Bağlantı yok/);
});

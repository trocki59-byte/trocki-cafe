import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
test('a valid ready push shows a generic notification and click opens the pickup menu',async()=>{
 const callbacks=new Map<string,(event:any)=>void>();
 const base='https://example.org/trocki-cafe/';
 const received:any[]=[];const opened:string[]=[];
 const sw={
  registration:{scope:base,showNotification:async(title:string,opts:any)=>{received.push([title,opts]);}},
  addEventListener:(name:string,cb:(e:any)=>void)=>callbacks.set(name,cb),
  clients:{matchAll:async()=>[],openWindow:async(url:string)=>{opened.push(url);}}
 };
 runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self:sw,URL});
 const send=async(name:string,e:any)=>{
  let work:Promise<void>|undefined;
  callbacks.get(name)?.({...e,waitUntil:(p:Promise<void>)=>{work=p;}});
  await work;
 };
 const shop='a'.repeat(64);
 await send('push',{data:{json:()=>({kind:'pickup-ready',shop,tag:'dabe2325-7182-427f-a366-525adf9c7b9a',name:'SHOULD NOT SHOW'})}});
 assert.equal(received.length,1);
 assert.equal(received[0][0],'Siparişiniz hazır');
 assert.equal(received[0][1].body,'Siparişinizi teslim alabilirsiniz.');
 assert.doesNotMatch(JSON.stringify(received),/SHOULD NOT SHOW/);
 await send('notificationclick',{notification:{close(){},data:received[0][1].data,tag:received[0][1].tag}});
 assert.equal(opened[0],base+'isletme/musteri/#gelal='+shop);
 await send('notificationclick',{notification:{close(){},data:{shop:'https://bad.example/'},tag:received[0][1].tag}});
 assert.equal(opened.length,1);
});

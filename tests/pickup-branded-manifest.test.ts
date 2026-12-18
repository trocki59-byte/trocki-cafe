import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
test('manifest installs each cafe under a distinct public identity with no private fields',async()=>{
 const host='https://trocki59-byte.github.io';
 const a='a'.repeat(64),b='b'.repeat(64);
 const calls:string[]=[];
 let request:(r:Request)=>Promise<Response>;
 const code=readFileSync(new URL('../supabase/functions/cafe-pickup-manifest/index.ts',import.meta.url),'utf8');
 runInNewContext(stripTypeScriptTypes(code),{
  Deno:{env:{get:()=> 'https://api.example'},serve:(f:typeof request)=>{request=f;}},
  URL,Response,AbortSignal,fetch:async(_:string,data:RequestInit)=>{
   const {p_key}=JSON.parse(String(data.body));calls.push(p_key);
   return Response.json({name:p_key===a?'Mola Cafe':'Başka Cafe',secret:'never in the manifest'});
  }
 });
 const open=(key:string,origin=host)=>request(new Request('https://api.example/functions/v1/cafe-pickup-manifest?kafe='+key,{headers:{origin}}));
 const first=await open(a), second=await open(b);
 const x=await first.json(),y=await second.json();
 assert.equal(first.headers.get('access-control-allow-origin'),host);
 assert.equal(x.start_url,host+'/trocki-cafe/isletme/musteri/?kafe='+a);
 assert.equal(y.start_url,host+'/trocki-cafe/isletme/musteri/?kafe='+b);
 assert.notEqual(x.id,y.id);
 assert.equal(x.short_name,'Mola Cafe');
 assert.equal(y.short_name,'Başka Cafe');
 assert.equal(x.secret,undefined);
 assert.equal((await open(a,'https://other.example')).status,403);
 assert.equal((await open('invalid')).status,404);
 assert.deepEqual(calls,[a,b]);
});

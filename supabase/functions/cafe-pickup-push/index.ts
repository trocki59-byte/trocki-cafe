import webPush from 'npm:web-push@3.6.7';

const origin='https://trocki59-byte.github.io';
const projectUrl=Deno.env.get('SUPABASE_URL')??'';
const roleKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
 'Access-Control-Allow-Headers':'content-type, authorization, apikey','Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
const hex=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const browserKey=/^[A-Za-z0-9_-]{87}$/;
const authKey=/^[A-Za-z0-9_-]{22}$/;
function safeEndpoint(raw:unknown):raw is string{
 if(typeof raw!=='string'||raw.length>2048)return false;
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.pathname==='/'||u.href!==raw)return false;
  const host=u.hostname;
  return ['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com',
   'wns.windows.com','web.push.apple.com'].includes(host)||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com');
 }catch{return false;}
}
class RpcError extends Error{constructor(readonly code:number){super('Database operation failed');}}
async function rpc<T>(name:string,params:Record<string,unknown>):Promise<T>{
 if(!projectUrl||!roleKey)throw new Error('Missing server configuration');
 const r=await fetch(projectUrl+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6500),
  headers:{'Content-Type':'application/json','apikey':roleKey,'Authorization':'Bearer '+roleKey},body:JSON.stringify(params)});
 if(!r.ok)throw new RpcError(r.status);
 const body=await r.text();return body?JSON.parse(body) as T:null as T;
}
type Keys={publicKey:string;privateKey:string};
let sharedKeys:Promise<Keys>|undefined;
function keys(){
 if(!sharedKeys)sharedKeys=(async()=>{
  const existing=await rpc<Keys|null>('cafe2_pickup_push_vapid',{});
  if(existing)return existing;
  const fresh=webPush.generateVAPIDKeys();
  const saved=await rpc<Keys>('cafe2_pickup_push_vapid',{p_public:fresh.publicKey,p_private:fresh.privateKey});
  if(!saved?.publicKey)throw Error('Notification keys unavailable');
  return saved;
 })().catch(e=>{sharedKeys=undefined;throw e;});
 return sharedKeys;
}
type Job={lease:string;tag:string;shop:string;endpoint:string;p256dh:string;auth:string};
async function dispatch(worker:string){
 const jobs=await rpc<Job[]>('cafe2_pickup_push_claim',{p_worker:worker});
 if(!jobs.length)return 0;
 const vapid=await keys();
 await Promise.all(jobs.map(async j=>{
  let result='discard';
  if(safeEndpoint(j.endpoint)&&hex.test(j.shop)&&uuid.test(j.tag)&&browserKey.test(j.p256dh)&&authKey.test(j.auth)){
   try{
    const msg=webPush.generateRequestDetails({endpoint:j.endpoint,keys:{p256dh:j.p256dh,auth:j.auth}},
      JSON.stringify({kind:'pickup-ready',shop:j.shop,tag:j.tag}),
      {TTL:1800,urgency:'high',vapidDetails:{subject:origin+'/trocki-cafe/',...vapid}});
    const r=await fetch(msg.endpoint,{method:msg.method,
      headers:msg.headers as Record<string,string>,body:msg.body?Uint8Array.from(msg.body):null,
      redirect:'manual',signal:AbortSignal.timeout(6500)});
    result=r.ok?'sent':r.status===429||r.status>=500?'retry':'discard';
    if(r.body)await r.body.cancel().catch(()=>{});
   }catch{result='retry';}
  }
  await rpc('cafe2_pickup_push_finish',{p_lease:j.lease,p_result:result}).catch(()=>{});
 }));
 return jobs.length;
}
Deno.serve(async req=>{
 const requestOrigin=req.headers.get('origin');
 if(requestOrigin&&requestOrigin!==origin)return json({error:'Forbidden'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 try{
  // Edge request body is bounded even when Content-Length is absent.
  const reader=req.body?.getReader();
  if(!reader)return json({error:'Invalid request'},400);
  let length=0,raw='';const decoder=new TextDecoder();
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   length+=value.length;
   if(length>8192){await reader.cancel();return json({error:'Request too large'},413);}
   raw+=decoder.decode(value,{stream:true});
  }
  let data;
  try{data=JSON.parse(raw+decoder.decode());}catch{return json({error:'Invalid request'},400);}
  if(!data||typeof data!=='object')return json({error:'Invalid request'},400);
  if(data.action==='config')return json({publicKey:(await keys()).publicKey});
  if(data.action==='dispatch'){
   const worker=req.headers.get('x-cafe-push-worker')??'';
   if(requestOrigin||!hex.test(worker))return json({error:'Forbidden'},403);
   return json({processed:await dispatch(worker)});
  }
  const s=data.subscription;
  if(!s||!safeEndpoint(s.endpoint)||typeof s.keys?.auth!=='string'||!authKey.test(s.keys.auth))return json({error:'Invalid subscription'},400);
  if(data.action==='unsubscribe'){
   await rpc('cafe2_pickup_push_unsubscribe',{p_endpoint:s.endpoint,p_auth:s.keys.auth});
   return json({ok:true});
  }
  if(data.action!=='subscribe'||typeof s.keys.p256dh!=='string'||!browserKey.test(s.keys.p256dh)||
     typeof data.shop!=='string'||!hex.test(data.shop)||!Array.isArray(data.orderIds)||
     data.orderIds.length<1||data.orderIds.length>12||!data.orderIds.every((x:unknown)=>typeof x==='string'&&uuid.test(x)))
   return json({error:'Invalid request'},400);
  const linked=await rpc<number>('cafe2_pickup_push_subscribe',{p_shop:data.shop,p_orders:[...new Set(data.orderIds)],
   p_endpoint:s.endpoint,p_p256dh:s.keys.p256dh,p_auth:s.keys.auth});
  return json({linked});
 }catch(e){
  if(e instanceof RpcError&&(e.code===401||e.code===403))return json({error:'Forbidden'},403);
  return json({error:'Notification service temporarily unavailable'},503);
 }
});

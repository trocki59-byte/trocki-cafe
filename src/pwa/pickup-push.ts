import {deployedConnection} from '../data/deployment.ts';
import {validPickupKey} from '../data/pickup.ts';

export type PickupPushState='off'|'on'|'blocked'|'install'|'unsupported';
const key='trocki-cafe-pickup-push-enabled-v1';
function remember(value:boolean){try{if(value)localStorage.setItem(key,'1');else localStorage.removeItem(key);}catch{/* Permission is still enforced by the browser. */}}
function optedIn(){try{return localStorage.getItem(key)==='1';}catch{return false;}}
const ios=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
function standalone(){return matchMedia('(display-mode: standalone)').matches||!!(navigator as Navigator&{standalone?:boolean}).standalone;}
export function pushState():PickupPushState{
 if(ios()&&!standalone())return 'install';
 if(!('Notification' in window)||!('serviceWorker' in navigator)||!('PushManager' in window))return 'unsupported';
 if(Notification.permission==='denied')return 'blocked';
 return optedIn()&&Notification.permission==='granted'?'on':'off';
}
type Action='config'|'subscribe'|'unsubscribe';
async function pushRequest<T>(action:Action,payload:Record<string,unknown>={}):Promise<T>{
 const r=await fetch(deployedConnection.url+'/functions/v1/cafe-pickup-push',{
  method:'POST',headers:{apikey:deployedConnection.key,'Content-Type':'application/json'},body:JSON.stringify({action,...payload}),
  referrerPolicy:'no-referrer',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)
 });
 if(!r.ok)throw Error('Bildirim servisine şu anda ulaşılamıyor.');
 return await r.json() as T;
}
async function pushManager(){
 let timer=0;
 try{
  const registration=await Promise.race([navigator.serviceWorker.ready,
   new Promise<never>((_,reject)=>{timer=window.setTimeout(()=>reject(Error('Uygulamayı kapatıp yeniden aç ve tekrar dene.')),8000);})]);
  return registration.pushManager;
 }finally{window.clearTimeout(timer);}
}
function serverKey(value:string){
 if(!/^[A-Za-z0-9_-]{87}$/.test(value))throw Error('Bildirim servisi hazır değil.');
 const binary=atob(value.replace(/-/g,'+').replace(/_/g,'/')+'=');
 return Uint8Array.from(binary,c=>c.charCodeAt(0));
}
export async function enablePickupPush(){
 const current=pushState();
 if(current==='on')return;
 if(current==='install')throw Error('iPhone’da önce uygulamayı Ana Ekrana Ekle, sonra simgesinden aç.');
 if(current==='unsupported')throw Error('Bu tarayıcı kapalıyken bildirim almayı desteklemiyor.');
 if(current==='blocked')throw Error('Bildirim izni kapalı. Telefonunun bildirim ayarlarından izin ver.');
 // Must happen before accessing configuration or storage: Safari requires a user gesture.
 if(await Notification.requestPermission()!=='granted')throw Error('Bildirim izni verilmedi.');
 const manager=await pushManager();
 if(!await manager.getSubscription()){
  const {publicKey}=await pushRequest<{publicKey:string}>('config');
  await manager.subscribe({userVisibleOnly:true,applicationServerKey:serverKey(publicKey)});
 }
 remember(true);
}
export async function disablePickupPush(){
 const manager=await pushManager();
 const sub=await manager.getSubscription();
 if(sub){
  const disabled=await sub.unsubscribe();
  if(!disabled&&await manager.getSubscription())throw Error('Telefonunun bildirim ayarlarından izni kapat.');
  void pushRequest('unsubscribe',{subscription:sub.toJSON()}).catch(()=>{});
 }
 remember(false);
}
export async function syncPickupPush(shop:string,orderIds:string[]){
 if(pushState()!=='on'||!validPickupKey(shop)||!orderIds.length)return;
 const manager=await pushManager(),sub=await manager.getSubscription();
 if(!sub){remember(false);throw Error('Bu telefonda bildirimleri yeniden aç.');}
 await pushRequest('subscribe',{shop,orderIds:[...new Set(orderIds)].slice(0,12),subscription:sub.toJSON()});
}

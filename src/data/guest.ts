import {guestAppUrl} from '../pwa/guest-qr.ts';
import {deployedConnection} from './deployment.ts';
export type GuestItem={productId:string;qty:number;note?:string};
export type GuestProduct={id:string;name:string;category:string;price:number;icon:string;available:boolean};
export type GuestMenu={browseKey?:string;name:string;table:number;products:GuestProduct[];acceptingOrders?:boolean;memberPercent?:number;memberThreshold?:number;memberProduct?:string;rewardProductId?:string|null};
export type GuestOrderStatus='waiting'|'accepted'|'rejected'|'expired';
export type GuestOrder={id:string;table:number;items:{name:string;qty:number;note:string}[];total:number;createdAt:string;customerMatch?:'registered'|'new'|null;discountPercent?:number|null;discountedTotal?:number|null;freeReward?:boolean};
export async function guestRequest<T>(method:string,body:Record<string,unknown>):Promise<T>{
 const result=await fetch(deployedConnection.url+'/rest/v1/rpc/'+method,{
  method:'POST',headers:{apikey:deployedConnection.key,'Content-Type':'application/json'},
  body:JSON.stringify(body),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
 });
 const data=await result.json();
 if(!result.ok)throw Object.assign(new Error(typeof data?.message==='string'?data.message:'Sipariş hizmetine ulaşılamadı.'),{code:data?.code});
 return data as T;
}
export function guestMenuUrl(key:string){
 if(!/^[a-f0-9]{64}$/.test(key))throw Error('Masa kodu geçersiz.');
 // The code stays in the URL fragment and is not sent to static hosting.
 const url=guestAppUrl(new URL(import.meta.env.BASE_URL,document.baseURI).href);
 url.hash='masa='+key;return url.href;
}

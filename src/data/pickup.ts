import {guestAppUrl} from '../pwa/guest-qr.ts';
export type PickupStatus='waiting'|'preparing'|'ready'|'delivered'|'cancelled'|'expired';
export type PickupReceipt={status:PickupStatus;code:string;total:number};
export type PickupOrder=PickupReceipt&{id:string;name:string;createdAt:string;items:{name:string;qty:number;price:number}[]};
export type PickupStep='prepare'|'ready'|'cash'|'card'|'gift'|'cancel';
export const validPickupKey=(key:string)=>/^[a-f0-9]{64}$/.test(key);
const pickupPreference='trocki-cafe-pickup-shop-v1';
export function pickupShopUrl(base:string,key:string,install=false){
 const url=guestAppUrl(base);
 if(validPickupKey(key)){
  url.searchParams.set('kafe',key);
  if(install)url.searchParams.set('kur','1');
 }
 return url.href;
}
export function pickupManifestUrl(provider:string,key:string){
 const url=new URL('/functions/v1/cafe-pickup-manifest',provider);
 url.searchParams.set('kafe',key);
 return url.href;
}
export function readPickupEntry(url:URL,remembered:string|null=''){
 const fragment=new URLSearchParams(url.hash.slice(1));
 if(fragment.has('masa'))return '';
 const key=url.searchParams.get('kafe')??fragment.get('gelal')??remembered??'';
 return validPickupKey(key)?key:'';
}
export function rememberedPickup(){
 try{return localStorage.getItem(pickupPreference);}catch{return null;}
}
// Leave a legacy home-screen shortcut attached to its original shop.
// Newly installed shops carry their own keys in their individual start URLs.
export function rememberPickupIfFirst(key:string){
 if(!validPickupKey(key))return;
 try{if(!validPickupKey(localStorage.getItem(pickupPreference)||''))localStorage.setItem(pickupPreference,key);}catch{/* An explicit installation link still works. */}
}

// Recovery accepts only this app's café install links, never a staff or table QR.
export function readPickupInstallQr(raw:string,base:string){
 try{
  const candidate=new URL(raw.trim()),home=guestAppUrl(base);
  if(candidate.username||candidate.password||candidate.origin!==home.origin||candidate.pathname!==home.pathname)return null;
  return readPickupEntry(candidate)||null;
 }catch{return null;}
}

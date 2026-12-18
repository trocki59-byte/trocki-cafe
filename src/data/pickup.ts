import {guestAppUrl} from '../pwa/guest-qr.ts';
export type PickupStatus='waiting'|'preparing'|'ready'|'delivered'|'cancelled'|'expired';
export type PickupReceipt={status:PickupStatus;code:string;total:number};
export type PickupShop={name:string;key:string};
export type PickupOrder=PickupReceipt&{id:string;name:string;createdAt:string;items:{name:string;qty:number;price:number}[]};
export type PickupStep='prepare'|'ready'|'cash'|'card'|'gift'|'cancel';
export const validPickupKey=(key:string)=>/^[a-f0-9]{64}$/.test(key);
export function pickupShopUrl(base:string,key:string,install=false){
 const url=guestAppUrl(base);
 if(validPickupKey(key)){
  if(install)url.searchParams.set('kur','1');
  url.hash='gelal='+key;
 }
 return url.href;
}

import type {GuestOrderStatus} from './guest.ts';
export type GuestProfile={phone:string};
export type GuestHistory={id:string;place:string;table:number;date:number;total:number;status:GuestOrderStatus};
export function cleanGuestProfile(phone:string):GuestProfile{
 phone=phone.trim().replace(/[\s().-]+/g,'');
 if(!/^\+?[0-9]{10,15}$/.test(phone))throw Error('Geçerli telefon numaranı yaz.');
 return {phone};
}
export function rememberGuestOrder(history:GuestHistory[],row:GuestHistory){
 return [row,...history.filter(x=>x.id!==row.id)].sort((a,b)=>b.date-a.date).slice(0,30);
}

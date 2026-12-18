import type {GuestOrderStatus} from './guest.ts';
export type GuestProfile={first:string;last:string;phone:string};
export type GuestHistory={id:string;place:string;table:number;date:number;total:number;status:GuestOrderStatus;member?:boolean};
export function cleanGuestProfile(first:string,last:string,phone:string):GuestProfile{
 first=first.trim();last=last.trim();phone=phone.trim().replace(/[\s().-]+/g,'');
 if(!first||!last||first.length>60||last.length>60||!/^\+?[0-9]{10,15}$/.test(phone))throw Error('Adını, soyadını ve geçerli telefon numaranı yaz.');
 return {first,last,phone};
}
export function rememberGuestOrder(history:GuestHistory[],row:GuestHistory){
 return [row,...history.filter(x=>x.id!==row.id)].sort((a,b)=>b.date-a.date).slice(0,30);
}

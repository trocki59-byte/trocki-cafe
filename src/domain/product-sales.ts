import type {Bill} from './bill.ts';

const dateFormat = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Istanbul', year:'numeric', month:'2-digit', day:'2-digit'});
const nameOrder = new Intl.Collator('tr-TR');

export function businessDate(value: string | Date): string {
 return dateFormat.format(typeof value==='string'?new Date(value):value);
}

export function productSalesForDate(bills: readonly Bill[], date: string) {
 const rows = new Map<string,{productId:string; name:string; qty:number; lastSale:number}>();
 for (const bill of bills) {
  if (!bill.closedAt || businessDate(bill.closedAt)!==date) continue;
  const lastSale = Date.parse(bill.closedAt);
  for (const item of bill.items) {
   if (item.qty<=0) continue;
   const row = rows.get(item.productId);
   if (!row) {
    rows.set(item.productId,{productId:item.productId,name:item.name,qty:item.qty,lastSale});
   } else {
    row.qty+=item.qty;
    if (lastSale>row.lastSale || lastSale===row.lastSale && nameOrder.compare(item.name,row.name)<0) {
     row.name=item.name;
     row.lastSale=lastSale;
    }
   }
  }
 }
 return [...rows.values()].sort((a,b)=>b.qty-a.qty || nameOrder.compare(a.name,b.name) || nameOrder.compare(a.productId,b.productId))
  .map(({productId,name,qty})=>({productId,name,qty}));
}

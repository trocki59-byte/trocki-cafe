import type {Bill} from './bill.ts';
import {businessDate} from './product-sales.ts';
type NameMap=Readonly<Record<string,string>>;
const names=new Intl.Collator('tr-TR');
const desc=(a:string,b:string)=>Date.parse(b)-Date.parse(a);
function actor(id:string,recorded:string|undefined,directory:NameMap){
 return {id:id||'unknown',name:recorded?.trim()||(Object.hasOwn(directory,id)?directory[id]:'')||'Personel adı kayıtlı değil'};
}
export function detailedStaffReport(bills:readonly Bill[], date:string,directory:NameMap={}){
 const sold=bills.filter(b=>b.closedAt&&businessDate(b.closedAt)===date).flatMap(b=>b.items.filter(x=>x.qty>0).map(x=>({...x,at:b.closedAt!,table:b.table,billId:b.id,actor:actor(x.createdBy,x.createdByName,directory),total:x.qty*x.price}))).sort((a,b)=>desc(a.at,b.at)||(a.table??0)-(b.table??0));
 const payments=bills.flatMap(b=>b.payments.filter(x=>businessDate(x.at)===date).map(x=>({...x,table:b.table,billId:b.id,actor:actor(x.createdBy,x.createdByName,directory)}))).sort((a,b)=>desc(a.at,b.at)||(a.table??0)-(b.table??0));
 const sellers=new Map<string,{name:string;quantity:number;amount:number;bills:Set<string>;rows:typeof sold}>();
 const cashiers=new Map<string,{name:string;cash:number;card:number;total:number;count:number}>();
 for(const row of sold){
  const g=sellers.get(row.actor.id)||{name:row.actor.name,quantity:0,amount:0,bills:new Set<string>(),rows:[]};
  g.quantity+=row.qty; g.amount+=row.total;g.bills.add(row.billId);g.rows.push(row);sellers.set(row.actor.id,g);
 }
 for(const row of payments){
  const g=cashiers.get(row.actor.id)||{name:row.actor.name,cash:0,card:0,total:0,count:0};
  g[row.method]+=row.amount;g.total+=row.amount;g.count++;cashiers.set(row.actor.id,g);
 }
 return {sales:[...sellers.entries()].map(([id,g])=>({id,name:g.name,quantity:g.quantity,amount:g.amount,bills:g.bills.size,rows:g.rows})).sort((a,b)=>b.amount-a.amount||names.compare(a.name,b.name)),
 payments,cashiers:[...cashiers.entries()].map(([id,g])=>({id,...g})).sort((a,b)=>b.total-a.total||names.compare(a.name,b.name))};
}

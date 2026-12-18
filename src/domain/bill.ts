import {categories,mergeMenuProducts} from './catalog.ts';
export {categories} from './catalog.ts';
export type Role = 'manager' | 'cashier' | 'waiter';
export interface Staff { id:string; name:string; role:Role; active?:boolean }
export interface StaffProfile { address:string; phone:string; email:string; photo:string }
export interface Product { id:string; name:string; category:string; price:number; active:boolean; icon:string; stock?:number|null }
export interface Item { id:string; productId:string; name:string; price:number; qty:number; note:string; createdBy:string; createdByName?:string }
export interface Payment { id:string; amount:number; method:'cash'|'card'; at:string; createdBy:string; createdByName?:string }
export interface Bill { id:string; table:number|null; channel?:'pickup'; items:Item[]; payments:Payment[]; openedAt:string; closedAt:string|null }
export interface State { companyName?:string; tableCount:number; products:Product[]; bills:Bill[]; requests:Record<string,string> }
export interface View extends Omit<State,'requests'> { staff:Staff; members:Staff[]; staffNames?:Record<string,string>; companyLogoVersion?:string }
export type Action =
 | {type:'add_order'; table:number; items:{productId:string;qty:number;note?:string}[]}
 | {type:'counter_sale';items:{productId:string;qty:number;note?:string}[];method:'cash'|'card';expectedTotal:number}
 | {type:'change_item'; billId:string; itemId:string; qty?:number; delta?:1|-1}
 | {type:'pay';billId:string;amount:number;method:'cash'|'card'}
 | {type:'save_product';product:Product}
 | {type:'set_stock';productId:string;quantity:number|null;expected:number|null}
 | {type:'set_tables';count:number}
 | {type:'set_company_name';name:string}
 | {type:'set_company_details';logo?:string;info:{name:string;address:string;phone:string;email:string;taxOffice:string;taxNumber:string}}
 | {type:'set_member';member:Staff;remove?:boolean;profile?:StaffProfile};
export const money=(n:number)=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:2}).format(n/100);
export function parseMoney(value:string):number {
 const v=value.trim().replace(',','.');
 if(!/^\d+(\.\d{1,2})?$/.test(v)) throw Error('Geçerli bir tutar girin (örnek: 120,50).');
 const [whole,part='']=v.split('.'); const n=Number(whole)*100+Number(part.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)) throw Error('Tutar çok büyük.'); return n;
}
export const total=(bill:Bill)=>bill.items.reduce((s,i)=>s+i.price*i.qty,0);
export const paid=(bill:Bill)=>bill.payments.reduce((s,p)=>s+p.amount,0);
export const remainingBalance=(bill:Bill)=>total(bill)-paid(bill);
export function initialState():State {
 const rows:[string,string,string,number,string][]=[
 ['cikolatali-pasta','Çikolatalı Pasta','Pastalar',18000,'cake'],['frambuazli-pasta','Frambuazlı Pasta','Pastalar',17000,'berry'],['san-sebastian','San Sebastian','Pastalar',19000,'cheesecake'],['limonlu-kek','Limonlu Kek','Kekler',9500,'lemon'],['havuc-kek','Havuçlu Cevizli Kek','Kekler',11000,'cake'],['brownie','Brownie','Kekler',12500,'brownie'],['tuzlu-kurabiye','Tuzlu Kurabiye','Kuru Pastalar',6500,'cookie'],['bademli-kurabiye','Bademli Kurabiye','Kuru Pastalar',7500,'cookie'],['cay','Demleme Çay','Çaylar',4000,'tea'],['ada-cayi','Ada Çayı','Çaylar',7000,'herbal'],['ihlamur','Ihlamur','Çaylar',7500,'herbal'],['yesil-cay','Yeşil Çay','Çaylar',6500,'herbal'],['turk-kahvesi','Türk Kahvesi','Kahveler',12000,'coffee'],['latte','Caffè Latte','Kahveler',14000,'latte'],['americano','Americano','Kahveler',11000,'coffee'],['cappuccino','Cappuccino','Kahveler',14000,'latte']];
 return {tableCount:12,products:mergeMenuProducts(rows.map(([id,name,category,price,icon])=>({id,name,category,price,icon,active:true}))),bills:[],requests:{}};
}
const integer=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export const maxStock=1000000;
function adjustStock(product:Product|undefined,delta:number){
 if(!product||product.stock==null)return;
 const next=product.stock+delta;
 if(next<0)throw Error(product.name+': Yetersiz stok.');
 if(!integer(next,0,maxStock))throw Error('Stok üst sınırı aşıldı.');
 product.stock=next;
}
export function snapshot(state:State,staff:Staff):View {return {companyName:state.companyName??'',tableCount:state.tableCount,products:state.products,bills:state.bills.filter(b=>staff.role!=='waiter'||!b.closedAt).map(b=>({...b,items:b.items.map(i=>({...i,createdByName:i.createdByName||(i.createdBy===staff.id?staff.name:undefined)}))})),staff,members:[]};}
export function applyAction(input:State,action:Action,staff:Staff,requestId:string):State {
 if(action.type==='counter_sale')throw Error('Tezgâh satışı işletme bağlantısı gerektirir.');
 if(!['manager','cashier','waiter'].includes(staff.role)) throw Error('Yetkiniz yok.');
 const signature=JSON.stringify({action,user:staff.id});
 if(input.requests[requestId]) {if(input.requests[requestId]!==signature) throw Error('İşlem kimliği başka bir işlemde kullanıldı.'); return input;}
 const s=structuredClone(input); const now=new Date().toISOString();
 if(['save_product','set_stock','set_tables','set_member','set_company_name'].includes(action.type)&&staff.role!=='manager') throw Error('Bu işlem için yönetici yetkisi gerekiyor.');
 if(action.type==='add_order') {
  if(!integer(action.table,1,s.tableCount)||!action.items.length||action.items.length>100) throw Error('Masa veya sipariş geçersiz.');
  const items=action.items.map(i=>{const p=s.products.find(p=>p.id===i.productId&&p.active); if(!p||!integer(i.qty,1,99)||(i.note?.length??0)>300) throw Error('Ürün, adet veya not geçersiz.');adjustStock(p,-i.qty);return {id:crypto.randomUUID(),productId:p.id,name:p.name,price:p.price,qty:i.qty,note:(i.note??'').trim(),createdBy:staff.id,createdByName:staff.name};});
  let b=s.bills.find(b=>b.table===action.table&&!b.closedAt);
  if(!b){b={id:crypto.randomUUID(),table:action.table,items:[],payments:[],openedAt:now,closedAt:null};s.bills.push(b);} b.items.push(...items);
 } else if(action.type==='pay'||action.type==='change_item') {
  const b=s.bills.find(b=>b.id===action.billId&&!b.closedAt); if(!b) throw Error('Hesap kapanmış veya bulunamadı.');
  if(action.type==='pay') {
   if(staff.role==='waiter') throw Error('Ödeme alma yetkiniz yok.');
   if(!integer(action.amount,1,remainingBalance(b))||!['cash','card'].includes(action.method)) throw Error('Ödeme tutarı kalan hesaptan fazla veya geçersiz.');
   b.payments.push({id:requestId,amount:action.amount,method:action.method,at:now,createdBy:staff.id,createdByName:staff.name}); if(!remainingBalance(b)) b.closedAt=now;
  } else {
   const i=b.items.find(i=>i.id===action.itemId); if(!i) throw Error('Sipariş bulunamadı.');
   if((action.qty===undefined)===(action.delta===undefined)||action.delta!==undefined&&![1,-1].includes(action.delta)) throw Error('Geçersiz adet işlemi.');
   const qty=action.qty??(i.qty+action.delta!);
   if(!integer(qty,0,99)) throw Error('Adet 0–99 arasında olmalı.');
   if(qty<i.qty&&staff.role==='waiter') throw Error('Azaltma ve iptal için kasiyer gerekiyor.');
   adjustStock(s.products.find(p=>p.id===i.productId),i.qty-qty);
   i.qty=qty; if(remainingBalance(b)<0) throw Error('Tahsil edilen tutarın altına düşülemez.');
   if(!remainingBalance(b)) b.closedAt=now;
  }
 } else if(action.type==='save_product') {
  const p=action.product; if(!/^[a-zA-Z0-9_-]{1,100}$/.test(p.id)||!p.name.trim()||p.name.length>80||!categories.includes(p.category)||!integer(p.price,1,10000000)||typeof p.active!=='boolean') throw Error('Ürün bilgilerini kontrol edin.');
  const index=s.products.findIndex(i=>i.id===p.id);const {stock:ignored,...details}=p;
  if(index<0)s.products.push(details);else s.products[index]={...s.products[index],...details};
 } else if(action.type==='set_stock') {
  const p=s.products.find(p=>p.id===action.productId);if(!p)throw Error('Ürün bulunamadı.');
  if(action.quantity!==null&&!integer(action.quantity,0,maxStock)||action.expected!==null&&!integer(action.expected,0,maxStock))throw Error('Stok 0–1.000.000 arasında tam sayı olmalıdır.');
  if((p.stock??null)!==action.expected)throw Error('Stok başka cihazda değişti. Ürünü yeniden açıp sayımı güncelleyin.');
  p.stock=action.quantity;
 } else if(action.type==='set_tables') {
  if(!integer(action.count,1,100)||s.bills.some(b=>!b.closedAt&&b.table!==null&&b.table>action.count)) throw Error('Masa sayısı 1–100 olmalı; dolu masa kaldırılamaz.');s.tableCount=action.count;
 } else if(action.type==='set_company_name') {
  if(typeof action.name!=='string'||/[\p{Cc}]/u.test(action.name)) throw Error('Şirket adı geçersiz.');
  const name=action.name.trim();
  if([...name].length>100) throw Error('Şirket adı en fazla 100 karakter olabilir.');
  s.companyName=name;
 } else {throw Error('Personel yönetimi ortak sistemde kullanılabilir.');}
 s.requests[requestId]=signature; return s;
}

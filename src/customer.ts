import {guestRequest,type GuestMenu,type GuestItem,type GuestOrderStatus} from './data/guest.ts';
import {money,type Product} from './domain/bill.ts';
import {categoryMatches,packageTabs,hasPackagingArt,productMedia} from './ui/product-media.ts';
import {escape as e,icon} from './ui/icons.ts';

const root=document.querySelector<HTMLDivElement>('#app')!;
const key=new URLSearchParams(location.hash.slice(1)).get('masa')||'';
const isKey=/^[a-f0-9]{64}$/.test(key);
const storageKey='trocki-cafe-guest:'+key;
type Order={id:string;items:GuestItem[];total:number;status?:GuestOrderStatus};
let menu:GuestMenu|null=null,category='Tümü',query='',error='',loading=true,sending=false;
let cart=new Map<string,number>();
let current:Order|null=null;
try{current=JSON.parse(sessionStorage.getItem(storageKey)||'null');}catch{/* No prior order in this tab. */}
const msg=(err:unknown)=>err instanceof Error?err.message:'Bağlantı kurulamadı.';
function remember(){try{if(current)sessionStorage.setItem(storageKey,JSON.stringify(current));else sessionStorage.removeItem(storageKey);}catch{/* Browser storage is optional. */}}
const statuses:Record<GuestOrderStatus,[string,string]>={
 waiting:['Sipariş kasaya ulaştı','Kasanın onayı bekleniyor. Bu ekrandan durumu takip edebilirsin.'],
 accepted:['Siparişiniz alındı','Kasa siparişi onayladı. Ödeme kasada alınır.'],
 rejected:['Sipariş kabul edilmedi','Dilersen menüden yeniden sipariş gönderebilirsin.'],
 expired:['Siparişin süresi doldu','Dilersen yeni sipariş oluşturabilirsin.'],
};
function button(title:string,action:string,cls='button secondary',disabled=false){return `<button type="button" class="${cls}" data-guest="${e(action)}" ${disabled?'disabled':''}>${e(title)}</button>`;}
function totals(){
 const index=new Map(menu?.products.map(p=>[p.id,p]));
 const rows=[...cart].flatMap(([id,qty])=>{const p=index.get(id);return p?[{p,qty}]:[]});
 return {rows,total:rows.reduce((s,x)=>s+x.p.price*x.qty,0),units:rows.reduce((s,x)=>s+x.qty,0)};
}
function render(){
 const {rows,total,units}=totals();
 const products=(menu?.products||[]).map(p=>({...p,active:true} satisfies Product));
 const groups=['Tümü',...packageTabs(products),...new Set(products.map(p=>p.category))];
 const welcome=`<header class="guest-hero"><div class="guest-shell"><span class="guest-kicker">MASADAN SİPARİŞ</span><h1>${e(menu?.name||'Troçki Kafe')}</h1>${menu?`<p>Masa ${menu.table} · Menüden seç, siparişini kasaya gönder.</p>`:'<p>Masanızdaki QR kodu ile menüyü açın.</p>'}</div></header>`;
 let main='';
 if(!menu)main=`<section class="guest-panel"><h2>${loading?'Menü yükleniyor…':'Menü açılamadı'}</h2>${error?`<p role="alert">${e(error)}</p>`:''}${isKey&&!loading?button('Tekrar Dene','refresh'):''}</section>`;
 else{
  const list=products.filter(p=>categoryMatches(p,category)&&p.name.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr').trim()));
  const result=current?.status?statuses[current.status]:null;
  if(result)main=`<section class="guest-panel guest-result"><span class="guest-result-icon">${icon(current?.status==='accepted'?'check':'receipt',30)}</span><h2>${e(result[0])}</h2><p>${e(result[1])}</p><p>Masa ${menu.table} · ${money(current!.total)}</p>${current?.status==='waiting'?button('Durumu Yenile','status'):button('Yeni Sipariş','new','button primary')}</section>`;
  else if(current)main=`<section class="guest-panel guest-result"><h2>Sipariş kontrol ediliyor</h2><p>Aynı siparişi tekrar denemek ikinci bir kayıt oluşturmaz.</p><p>${money(current.total)}</p>${button(sending?'Gönderiliyor…':'Tekrar Dene','submit','button primary',sending)}</section>`;
  else main=`<section class="guest-menu"><div class="guest-section-head"><h2>Menü</h2>${button('Menüyü Yenile','refresh','button secondary',loading)}</div>
  <label class="search">${icon('search',18)}<input id="guest-search" type="search" aria-label="Ürün ara" placeholder="Ürün ara…" value="${e(query)}"/></label>
  <div class="category-tabs">${groups.map(g=>button(g,'group:'+g,g===category?'active':'')).join('')}</div>
  <div class="guest-products">${list.map(p=>{
   const available=menu!.products.find(row=>row.id===p.id)!.available;
   const qty=cart.get(p.id)||0;
   return `<article class="guest-product"><div class="product-image${hasPackagingArt(p)?' packaged-drink-image':''}">${productMedia(p)}</div><div class="guest-product-content"><h3>${e(p.name)}</h3><strong>${money(p.price)}</strong><div class="guest-stepper">${qty?button('−','minus:'+p.id):''}${qty?`<span>${qty}</span>`:''}${button(available?(qty?'+':'Sepete Ekle'):'Tükendi','add:'+p.id,'button primary',!available)}</div></div></article>`;
  }).join('')||'<p>Bu aramada ürün bulunamadı.</p>'}</div></section>
  <section id="guest-basket" class="guest-panel"><h2>Sepetim</h2>${rows.map(({p,qty})=>`<div class="guest-cart-line"><span>${qty} × ${e(p.name)}</span><strong>${money(qty*p.price)}</strong></div>`).join('')||'<p>Henüz ürün seçmedin.</p>'}
  ${rows.length?`<div class="guest-cart-line"><strong>Toplam</strong><strong>${money(total)}</strong></div><p class="muted">Sipariş kasaya iletilir. Bu ekrandan ödeme alınmaz.</p>${button('Siparişi Gönder','submit','button primary wide',menu.acceptingOrders===false)}`:''}</section>
  ${units?button(`Sepetim · ${units} adet · ${money(total)}`,'basket','button primary guest-bottom'):''}`;
  if(menu.acceptingOrders===false&&!current)main='<p role="status" class="guest-error">Kasa şu an bağlantıda değil. Menüyü inceleyebilirsin; sipariş için lütfen görevliye danış.</p>'+main;
  if(error)main=`<p class="guest-error" role="alert">${e(error)}</p>`+main;
 }
 root.innerHTML=welcome+`<main class="guest-shell guest-main">${main}</main>`;
}
async function loadMenu(){
 if(!isKey){error='Lütfen kafenin masasında bulunan QR kodunu okut.';loading=false;render();return;}
 loading=true;render();
 try{menu=await guestRequest<GuestMenu>('cafe2_guest_menu',{p_key:key});error='';}
 catch(err){error=msg(err);}
 finally{loading=false;render();}
}
async function checkStatus(){
 if(!current?.status||current.status!=='waiting'||document.hidden)return;
 const id=current.id;
 try{
  const status=await guestRequest<GuestOrderStatus|null>('cafe2_guest_status',{p_key:key,p_id:id});
  if(status&&current?.id===id&&status!==current.status){current.status=status;remember();render();}
 }catch{/* Keep waiting; an intermittent connection is not a rejection. */}
}
async function submit(){
 if(sending||!menu||current?.status||(!current&&menu.acceptingOrders===false))return;
 if(!current){
  const {rows,total}=totals();if(!rows.length)return;
  current={id:crypto.randomUUID(),total,items:rows.map(({p,qty})=>({productId:p.id,qty}))};
  remember();
 }
 const order=current;
 sending=true;error='';render();
 try{
  order.status=await guestRequest<GuestOrderStatus>('cafe2_guest_submit',{p_key:key,p_id:order.id,p_items:order.items,p_total:order.total});
  cart.clear();remember();
 }catch(err){
  error=msg(err);
  if((err as {code?:string})?.code==='55000'){current=null;remember();menu.acceptingOrders=false;}
  if((err as {code?:string})?.code==='22023'){current=null;remember();if(error.includes('Fiyat'))await loadMenu();}
 }finally{sending=false;render();}
}
root.addEventListener('click',ev=>{
 const target=(ev.target as HTMLElement).closest<HTMLButtonElement>('[data-guest]');
 if(!target||target.disabled)return;
 const action=target.dataset.guest!;
 if(action.startsWith('add:')){
  if(current)return;
  const id=action.slice(4),count=cart.get(id)||0;
  if(!menu?.products.find(p=>p.id===id&&p.available)||count>=20)return;
  if(!count&&cart.size>=25){error='Bir siparişte en fazla 25 farklı ürün seçebilirsin.';render();return;}
  cart.set(id,count+1);error='';render();
 }else if(action.startsWith('minus:')){
  const id=action.slice(6),count=cart.get(id)||0;if(count<=1)cart.delete(id);else cart.set(id,count-1);render();
 }else if(action.startsWith('group:')){category=action.slice(6);render();}
 else if(action==='refresh')void loadMenu();
 else if(action==='submit')void submit();
 else if(action==='status')void checkStatus();
 else if(action==='new'){current=null;cart.clear();remember();error='';render();}
 else if(action==='basket')document.getElementById('guest-basket')?.scrollIntoView({behavior:'smooth'});
});
root.addEventListener('input',ev=>{
 const input=ev.target as HTMLInputElement;
 if(input.id!=='guest-search')return;
 query=input.value;render();document.querySelector<HTMLInputElement>('#guest-search')?.focus();
});
document.title='Troçki Kafe · Masa Menüsü';
document.querySelector('link[rel="manifest"]')?.remove();
void loadMenu();
setInterval(()=>void checkStatus(),4500);

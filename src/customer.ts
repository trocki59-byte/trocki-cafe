import {cleanGuestProfile,rememberGuestOrder,type GuestProfile,type GuestHistory} from './data/guest-profile.ts';
import {isInstalled,registerInstallation,requestInstallation} from './pwa/install.ts';
import {guestAppUrl} from './pwa/guest-qr.ts';
import {guestRequest,type GuestMenu,type GuestProduct,type GuestItem,type GuestOrderStatus} from './data/guest.ts';
import {disablePickupPush,enablePickupPush,pushState,syncPickupPush} from './pwa/pickup-push.ts';
import {pickupShopUrl,readPickupInstallQr,readPickupEntry,rememberedPickup,rememberPickupIfFirst,type PickupReceipt,type PickupStatus} from './data/pickup.ts';
import {money,type Product} from './domain/bill.ts';
import {categoryMatches,packageTabs,hasPackagingArt,productMedia} from './ui/product-media.ts';
import {escape as e,icon} from './ui/icons.ts';

const root=document.querySelector<HTMLDivElement>('#app')!;
const dialog=document.querySelector<HTMLDialogElement>('#modal')!;
const base=new URL(import.meta.env.BASE_URL,document.baseURI).href;
const appUrl=guestAppUrl(base);
const profileKey='trocki-cafe-guest-profile-v1';
type LocalProfile={id:string;details:GuestProfile;history:GuestHistory[]};
let profile:LocalProfile|null=null;
try{const raw=JSON.parse(localStorage.getItem(profileKey)||'null') as LocalProfile|null;if(raw?.id&&raw.details&&Array.isArray(raw.history))profile=raw;}catch{/* No saved profile. */}
function saveProfile(p:LocalProfile|null){
 if(p)localStorage.setItem(profileKey,JSON.stringify(p));else localStorage.removeItem(profileKey);
 profile=p;
}
function guestDialog(title:string,content:string){
 if(dialog.open)dialog.close();
 dialog.innerHTML=`<header class="guest-dialog-head"><h2>${e(title)}</h2><button type="button" data-guest-dialog="close" aria-label="Kapat">×</button></header>`+content;
 dialog.showModal();
}
function installGuide(){
 guestDialog('Telefonuna ekle',`<p><strong>iPhone:</strong> Safari’de <strong>Paylaş → Ana Ekrana Ekle → Ekle</strong>.</p>
 <p><strong>Android:</strong> Aşağıdaki düğmeye bas. Kurulum penceresi açılmazsa Chrome menüsünden <strong>Uygulamayı yükle</strong> veya <strong>Ana ekrana ekle</strong>.</p>
 <button type="button" data-guest-dialog="install-now" class="button primary wide">Yüklemeyi Başlat</button><p class="muted" data-install-state role="status"></p>
 <p class="muted">${isPickup?'Kafenin Gel-Al menüsü hazır. Ana ekrandaki simge bu kafeyi açar.':'Gel-Al için kafenin kendi kurulum QR kodunu okut. Masa servisi için masanın QR kodunu kullan.'} Kurmadan da devam edebilirsin.</p>`);
}
function showProfile(){
 const d=profile?.details;
 const statusesLocal={waiting:'Kasaya iletildi',accepted:'Kasa onayladı',rejected:'Kabul edilmedi',expired:'Süresi doldu'};
 const h=profile?.history.map(r=>`<li><strong>${e(r.place)} · ${r.table?'Masa '+r.table:'Gel-Al'}</strong><br><small>${e(new Date(r.date).toLocaleString('tr-TR'))} · ${money(r.total)} · ${statusesLocal[r.status]}</small></li>`).join('')||'<li>Bu cihazda henüz kayıtlı sipariş yok.</li>';
 guestDialog(d?'Müşteri Profilim':'Müşteri Profili',`<p>Sipariş vermek için profil oluştur. SMS gönderilmez. Sipariş geçmişin bu cihazda kalır; gel-al siparişinde işletme teslim için adını görür. Telefonun müşteri kaydını eşleştirmek için kullanılır.</p>
 <form id="guest-profile-form">
 <label class="field">Ad<input name="first" autocomplete="given-name" maxlength="60" value="${e(d?.first||'')}" required></label>
 <label class="field">Soyad<input name="last" autocomplete="family-name" maxlength="60" value="${e(d?.last||'')}" required></label>
 <label class="field">Telefon numarası<input type="tel" name="phone" autocomplete="tel" maxlength="30" value="${e(d?.phone||'')}" required></label>
 <button class="button primary wide" type="submit">${d?'Profili Güncelle':'Profili Oluştur'}</button>
 <p class="form-error" role="alert"></p></form>
 ${d?`<h3>Bu cihazdaki siparişler</h3><ul class="guest-history">${h}</ul><button type="button" class="button secondary" data-guest-dialog="delete">Profili ve Yerel Geçmişi Sil</button>`:''}`);
}
dialog.addEventListener('submit',event=>{
 const form=event.target as HTMLFormElement;
 if(form.id==='pickup-reconnect-form'){
  event.preventDefault();
  const code=readPickupInstallQr(String(new FormData(form).get('link')||''),base);
  if(code){dialog.close();location.replace(pickupShopUrl(base,code));return;}
  const warning=form.querySelector('[role=alert]');
  if(warning)warning.textContent='Gel-Al Ayarları’ndaki müşteri bağlantısını kullan. Masa veya personel bağlantısı olmaz.';
  return;
 }
 if(form.id!=='guest-profile-form')return;event.preventDefault();
 const f=new FormData(form);
 try{
  const details=cleanGuestProfile(String(f.get('first')),String(f.get('last')),String(f.get('phone')));
  const unchanged=profile&&JSON.stringify(profile.details)===JSON.stringify(details);
  if(isPickup&&!unchanged&&pickupOrdersForProfile().some(activePickup))throw Error('Profilini değiştirmeden önce açık gel-al siparişinin tamamlanmasını bekle.');
  saveProfile({id:unchanged?profile!.id:crypto.randomUUID(),details,history:unchanged?profile!.history:[]});if(!unchanged)pickupDraft=null;campaign=null;dialog.close();render();void loadCampaign();
 }catch(err){const n=form.querySelector('[role=alert]');if(n)n.textContent=msg(err);}
});
dialog.addEventListener('click',event=>{
 const action=(event.target as Element).closest<HTMLButtonElement>('[data-guest-dialog]')?.dataset.guestDialog;
 if(action==='close')dialog.close();
 if(action==='install-now')void (async()=>{
  const state=dialog.querySelector<HTMLElement>('[data-install-state]');
  try{
   const outcome=await requestInstallation();
   if(outcome==='accepted'||outcome==='installed')dialog.close();
   else if(state&&outcome==='instructions')state.textContent='Yukarıdaki iPhone veya Android adımlarını kullan.';
  }catch{if(state)state.textContent='Kurulum penceresi açılamadı. Tarayıcı menüsünü kullan.';}
 })();
 if(action==='delete')guestDialog('Yerel profil silinsin mi?','<p>Bu cihazdaki profil ve geçmiş silinir. Kasaya iletilmiş siparişler silinmez.</p><button type="button" class="button secondary" data-guest-dialog="confirm-delete">Sil</button><p class="form-error" role="alert"></p>');
 if(action==='confirm-delete'){try{if(isPickup&&pickupOrdersForProfile().some(activePickup))throw Error('Açık sipariş tamamlanmadan profil silinemez.');saveProfile(null);pickupDraft=null;campaign=null;dialog.close();render();}catch{const n=dialog.querySelector('[role=alert]');if(n)n.textContent='Profil silinemedi. Açık siparişi veya tarayıcı ayarlarını kontrol et.';}}
});

const key=new URLSearchParams(location.hash.slice(1)).get('masa')||'';
const isKey=/^[a-f0-9]{64}$/.test(key);
const storageKey='trocki-cafe-guest:'+key;
const pickupDraftKey='trocki-cafe-pickup-orders-v1';
const pickupKey=readPickupEntry(new URL(location.href),rememberedPickup());
const isPickup=Boolean(pickupKey);
let showPickupSetup=isPickup&&!isInstalled()&&new URLSearchParams(location.search).get('kur')==='1';
type PickupDraft={id:string;shop:string;profileId:string;items:GuestItem[];total:number;proof?:string;net?:number;receipt?:PickupReceipt;date:number;archived?:boolean};
let pickupDrafts:PickupDraft[]=[];
try{const a=JSON.parse(localStorage.getItem(pickupDraftKey)||'[]');if(Array.isArray(a))pickupDrafts=a;}catch{/* No saved pickup orders. */}
const activePickup=(entry:PickupDraft)=>!entry.receipt||['waiting','preparing','ready'].includes(entry.receipt.status);
function pickupOrdersForProfile(){
 return isPickup&&profile?pickupDrafts.filter(d=>d.shop===pickupKey&&d.profileId===profile!.id):[];
}
// Only an unconfirmed submission can interrupt the menu. Receipts are tracked separately.
let pickupDraft=pickupOrdersForProfile().find(d=>!d.receipt&&!d.archived)||null;
function storePickup(d:PickupDraft){
 pickupDrafts=[d,...pickupDrafts.filter(x=>x.id!==d.id)];
 try{localStorage.setItem(pickupDraftKey,JSON.stringify(pickupDrafts));}catch{/* Keep current session working. */}
}
function pickupStart(){
 return `<section class="guest-panel"><h2>Gel-Al Menünü Aç</h2><p>Bu simge henüz bir kafeye bağlı değil. Kafenin Gel-Al kurulum QR’ını uygulama içinden bir kez okut.</p><div class="button-row">${button('Kurulum QR’ını Okut','pickup-reconnect','button primary')}${button('Bağlantıyı Gir','pickup-link','button secondary')}</div></section>`;
}
const pickupLabels:Record<PickupStatus,[string,string]>={
 waiting:['Sipariş kasaya ulaştı','Siparişin hazır olduğunda burada görünür. Ödemeyi teslimde yapabilirsin.'],
 preparing:['Hazırlanıyor','Kafe siparişini hazırlıyor. Hazır olduğunda burada görünecek.'],
 ready:['Siparişin hazır','Teslim alırken adını veya sipariş kodunu söyle.'],
 delivered:['Teslim edildi','Afiyet olsun!'],
 cancelled:['Sipariş iptal edildi','Kafe siparişi iptal etti. Varsa kullanılan ödül iade edildi.'],
 expired:['Siparişin süresi doldu','Sipariş teslim alınmadığı için süresi doldu. Varsa kullanılan ödül iade edildi.']
};
function pendingPickupResult(){
 return `<section class="guest-panel" role="status"><h2>Sipariş kontrol ediliyor</h2><p>Tekrar denersen ikinci bir sipariş oluşmaz.</p>${button('Tekrar Dene','submit','button primary',sending)}</section>`;
}
function pickupArchiveRows(){
 return pickupOrdersForProfile().filter(d=>d.receipt&&!activePickup(d)).sort((a,b)=>b.date-a.date);
}
function showPickupArchive(){
 const closed=pickupArchiveRows();
 const list=closed.map(d=>{
  const receipt=d.receipt!,[title]=pickupLabels[receipt.status];
  return `<li><strong>${title}</strong> · ${money(receipt.total)}<br><small>Sipariş kodu: <strong>${e(receipt.code)}</strong> · ${e(new Date(d.date).toLocaleString('tr-TR'))}</small></li>`;
 }).join('');
 guestDialog('Sipariş Arşivi',list?`<p class="muted">Bu cihazdaki tamamlanan Gel-Al siparişleri.</p><ul class="guest-history">${list}</ul>`:'<p>Arşivde henüz sipariş yok.</p>');
}
function pickupActivityContent(){
 const rows=pickupOrdersForProfile().filter(d=>d.receipt&&activePickup(d)).sort((a,b)=>b.date-a.date).slice(0,8);
 const closed=pickupArchiveRows().length;
 const archive=closed?button('Sipariş Arşivi · '+closed,'pickup-archive'):'';
 if(!rows.length)return archive?`<div class="guest-entry-tools">${archive}</div>`:'';
 return `<section class="guest-panel pickup-activity"><div class="guest-section-head"><h2>Gel-Al Siparişlerim</h2><div class="button-row">${button('Durumu Yenile','status')}${archive}</div></div>
 <div class="pickup-receipts">${rows.map(d=>{
  const receipt=d.receipt!, [title,body]=pickupLabels[receipt.status];
  const payment=receipt.total?' · Teslimde ödeme':' · Ücretsiz';
  return `<article><h3>${title}</h3><p>Sipariş kodu: <strong>${e(receipt.code)}</strong> · ${money(receipt.total)}${payment}</p><small class="muted">${body}</small></article>`;
 }).join('')}</div></section>`;
}
let pushWorking=false,pushMessage='',pushRetry=false;
function pushCard(){
 if(!isPickup)return '';
 const state=pushState();
 const status=pushMessage?`<p class="muted" role="status">${e(pushMessage)}</p>`:'';
 if(state==='unsupported')return '';
 return `<div class="pickup-notifications"><div class="button-row">${button(state==='on'?'Bildirimleri Kapat':'Hazır Bildirimini Aç',state==='on'?'push-off':'push-on','button secondary',pushWorking)}
 ${state==='on'&&pushRetry?button('Bildirim Bağlantısını Yenile','push-retry','button secondary',pushWorking):''}</div>
 ${state==='install'?'<small class="muted">iPhone’da bildirim için uygulamayı ana ekrana ekle ve simgesinden aç.</small>':''}${status}</div>`;
}
async function updatePushOrders(){
 const orders=pickupOrdersForProfile().filter(d=>d.receipt&&activePickup(d)).sort((a,b)=>b.date-a.date);
 await syncPickupPush(pickupKey,orders.map(o=>o.id));
}
function paintPushCard(){
 const el=root.querySelector<HTMLElement>('[data-pickup-notifications]');
 if(el)el.innerHTML=pushCard();
}
function syncPushInBackground(){
 if(!isPickup||pushState()!=='on')return;
 void updatePushOrders().then(()=>{if(pushRetry){pushRetry=false;pushMessage='Hazır bildirimi bu telefonda açık.';paintPushCard();}}).catch(()=>{
  pushRetry=true;pushMessage='Bildirim bağlantısı kurulamadı. Sipariş durumunu yine burada görebilirsin.';paintPushCard();
 });
}
async function setPickupPush(action:string){
 if(pushWorking)return;
 pushWorking=true;pushMessage='';paintPushCard();
 try{
  if(action==='push-off'){await disablePickupPush();pushRetry=false;pushMessage='Hazır bildirimi kapatıldı.';}
  else{
   await enablePickupPush();await updatePushOrders();
   pushRetry=false;pushMessage='Hazır bildirimi bu telefonda açık.';
  }
 }catch(err){pushRetry=pushState()==='on';pushMessage=msg(err);}
 finally{pushWorking=false;paintPushCard();}
}
function paintPickupActivity(){
 const el=root.querySelector<HTMLElement>('[data-pickup-activity]');
 if(el)el.innerHTML=pickupActivityContent();
}
let pickupPolling=false,pickupCursor=0;
function finishPickup(d:PickupDraft,receipt:PickupReceipt){
 d.receipt=receipt;storePickup(d);
 if(pickupDraft?.id===d.id){pickupDraft=null;cart.clear();error='';campaign=null;}
}
async function pickupStatus(){
 if(!isPickup||pickupPolling||sending||document.hidden)return;
 const open=pickupOrdersForProfile().filter(d=>!d.archived&&(!d.receipt&&d===pickupDraft)||!!d.receipt&&activePickup(d));
 if(!open.length)return;
 pickupPolling=true;
 const rows=open.length<=8?open:[...open.slice(pickupCursor),...open.slice(0,pickupCursor)].slice(0,8);
 pickupCursor=open.length>8?(pickupCursor+8)%open.length:0;
 let restored=false,delivered=false,changed=false;
 try{
  await Promise.all(rows.map(async d=>{
   try{
    const receipt=await guestRequest<PickupReceipt|null>('cafe2_pickup_status',{p_key:pickupKey,p_id:d.id});
    if(!receipt||profile?.id!==d.profileId||receipt.status===d.receipt?.status)return;
    changed=true;restored||=pickupDraft?.id===d.id;delivered||=receipt.status==='delivered';
    finishPickup(d,receipt);
   }catch{/* A lost connection does not close or cancel the order. */}
  }));
  if(restored){render();window.scrollTo(0,0);syncPushInBackground();}
  else if(changed)paintPickupActivity();
  if(delivered||restored)void loadCampaign();
 }finally{pickupPolling=false;}
}
const cafeKey='trocki-cafe-remembered-menu-v1';
type BrowsingMenu={name:string;products:GuestProduct[];browseKey?:string};
let savedCafe:BrowsingMenu|null=null;
let savedFresh=false;
try{
 const value=JSON.parse(localStorage.getItem(cafeKey)||'null') as BrowsingMenu|null;
 if(value&&typeof value.name==='string'&&Array.isArray(value.products))savedCafe=value;
}catch{/* No saved cafe. */}
function saveCafe(value:BrowsingMenu){
 const {name,products,browseKey}=value;
 savedCafe={name,products,...(browseKey&&/^[a-f0-9]{64}$/.test(browseKey)?{browseKey}:{})};
 try{localStorage.setItem(cafeKey,JSON.stringify(savedCafe));}catch{/* Browsing still works. */}
}
async function loadSavedCafe(){
 if(!savedCafe?.browseKey)return;
 loading=true;render();
 try{
  const browseKey=savedCafe.browseKey;
  const data=await guestRequest<Omit<BrowsingMenu,'browseKey'>>('cafe2_customer_browse',{p_browse:browseKey});
  saveCafe({...data,browseKey});savedFresh=true;
 }catch{/* Display the saved menu without claiming prices are current. */}
 finally{loading=false;render();}
}
type Order={id:string;items:GuestItem[];total:number;status?:GuestOrderStatus;profileId?:string;date?:number;member?:GuestProfile;isMember?:boolean;discount?:{rate:number;total:number;proof:string;free?:boolean}};
let menu:GuestMenu|null=null,category='Tümü',query='',error='',loading=true,sending=false;
let cart=new Map<string,number>();
type Campaign={percent:number;threshold:number;points:number;rewards:number;proof:string;rewardProductId?:string|null};
let campaign:Campaign|null=null;
let loadingCampaign=false;
const quote=(rows:ReturnType<typeof totals>['rows'],rate:number,reward?:string|null)=>rows.reduce((sum,{p,qty})=>sum+(reward?p.price*(qty-(p.id===reward?1:0)):(p.price-Math.floor(p.price*rate/100))*qty),0);
async function loadCampaign(){
 if(loadingCampaign||!menu?.memberPercent||!profile)return;
 const orders=pickupDrafts.filter(d=>d.profileId===profile!.id&&d.receipt?.status==='delivered').map(d=>({id:d.id,date:d.date}));
 const table=profile.history.filter(h=>h.member&&h.status==='accepted');
 const proofs=(isPickup?[...orders,...table]:table).sort((a,b)=>b.date-a.date).map(h=>h.id).slice(0,30);
 if(!proofs.length){campaign=null;return;}
 loadingCampaign=true;const profileId=profile.id;
 try{
  const result=await guestRequest<Campaign|null>(isPickup?'cafe2_pickup_rewards':'cafe2_guest_campaign_status',{p_key:isPickup?pickupKey:key,p_proofs:proofs});
  if(profile?.id===profileId)campaign=result;
 }catch{campaign=null;}
 finally{loadingCampaign=false;render();}
}
let current:Order|null=null;
try{current=isKey?JSON.parse(sessionStorage.getItem(storageKey)||'null'):null;if(current&&!current.status&&!current.member&&!current.isMember)current=null;}catch{/* No prior order in this tab. */}
const msg=(err:unknown)=>err instanceof Error?err.message:'Bağlantı kurulamadı.';
function remember(){
 try{if(current)sessionStorage.setItem(storageKey,JSON.stringify(current));else sessionStorage.removeItem(storageKey);}catch{/* Browser storage is optional. */}
 if(current?.status&&current.profileId&&profile?.id===current.profileId&&menu){
  try{saveProfile({...profile,history:rememberGuestOrder(profile.history,{id:current.id,place:menu.name,table:menu.table,date:current.date??Date.now(),total:current.discount?.total??current.total,status:current.status,member:current.isMember})});}catch{/* The order is still live if local profile storage is unavailable. */}
 }
}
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
 const reward=menu?.rewardProductId?menu.products.find(p=>p.id===menu!.rewardProductId)?.name:null;
 const rewardReady=!campaign?.rewardProductId||rows.some(r=>r.p.id===campaign?.rewardProductId);
 const promo=menu?.memberPercent&&menu.memberProduct? `<div class="guest-campaign"><strong>${e(menu.memberProduct)} · ${menu.memberThreshold} puana ${reward?'1 '+e(reward)+' hediye':'%'+menu.memberPercent+' indirim'}</strong>
 <p class="muted">${campaign?`${campaign.points}/${campaign.threshold} puan · ${campaign.rewards} indirim hakkı`:'Üye olarak verdiğin ve ödediğin siparişlerde, bu ürünün her adedi bir puan kazandırır.'}</p>
 ${profile?button('Puanı Yenile','campaign-refresh','button secondary',loadingCampaign):''}
 ${campaign&&campaign.rewards>0?(rewardReady&&rows.length?`<p>Yeni toplam: <strong>${money(quote(rows,campaign.percent,campaign.rewardProductId))}</strong></p>${button(campaign.rewardProductId?'Hediyeyi Kullan ve Siparişi Gönder':'İndirimi Kullan ve Siparişi Gönder','submit-discount','button primary wide',menu.acceptingOrders===false)}`:reward?`<p>Hediyeni kullanmak için ${e(reward)} ürününü sepete ekle.</p>`:''):''}</div>`:'';

 const browsing=!isKey?savedCafe:null;
 const products=(menu?.products||browsing?.products||[]).map(p=>({...p,active:true} satisfies Product));
 const groups=['Tümü',...packageTabs(products),...new Set(products.map(p=>p.category))];
 const tools=`<div class="guest-entry-tools">${isPickup&&menu&&!pickupDraft?button('Menüyü Aç','pickup-menu','button primary'):''}${button(profile?'Profilim':'Müşteri Profili','profile')}${!isInstalled()&&(isPickup||isKey)?button('Telefona Ekle','install'):''}${isInstalled()&&menu&&!isPickup?button('Başka Masa QR’ı','scan'):''}</div>`;
 const welcome=`<header class="guest-hero"><div class="guest-shell"><span class="guest-kicker">${isPickup?'GEL-AL':isKey?'MASADAN SİPARİŞ':'MÜŞTERİ MENÜSÜ'}</span><h1>${e(menu?.name||browsing?.name||'Troçki Kafe')}</h1>${isPickup?'<p>Gel-al · Siparişin adına hazırlanır.</p>':menu?`<p>Masa ${menu.table} · Menüden seç, siparişini kasaya gönder.</p>`:browsing?'<p>Bu kafenin menüsü telefonunda kayıtlı.</p>':'<p>Masanızdaki QR kodu ile menüyü açın.</p>'}</div></header>`;
 let main='';
 if(!menu)main=`<section class="guest-panel"><h2>${loading?'Menü yükleniyor…':'Menü açılamadı'}</h2>${error?`<p role="alert">${e(error)}</p>`:''}${(isKey||isPickup)&&!loading?button('Tekrar Dene','refresh'):''}</section>`;
 else if(isPickup&&pickupDraft)main=pendingPickupResult();
 else{
  const list=products.filter(p=>categoryMatches(p,category)&&p.name.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr').trim()));
  const result=current?.status==='accepted'&&current.discount?.free&&current.discount.total===0
    ?['Hediyen onaylandı','Bu QR siparişi için ücret alınmaz.']
    :current?.status?statuses[current.status]:null;
  if(result)main=`<section class="guest-panel guest-result"><span class="guest-result-icon">${icon(current?.status==='accepted'?'check':'receipt',30)}</span><h2>${e(result[0])}</h2><p>${e(result[1])}</p><p>Masa ${menu.table} · ${money(current!.discount?.total??current!.total)}${current!.discount?(current!.discount.free?' · Üye hediyesi':' · Üye indirimi'):''}</p>${current?.status==='waiting'?button('Durumu Yenile','status'):button('Yeni Sipariş','new','button primary')}</section>`;
  else if(current)main=`<section class="guest-panel guest-result"><h2>Sipariş kontrol ediliyor</h2><p>Aynı siparişi tekrar denemek ikinci bir kayıt oluşturmaz.</p><p>${money(current.total)}</p>${button(sending?'Gönderiliyor…':'Tekrar Dene','submit','button primary',sending)}</section>`;
  else main=`<section class="guest-menu"${isPickup?' id="pickup-menu"':''}><div class="guest-section-head"><h2>Menü</h2>${button('Menüyü Yenile','refresh','button secondary',loading)}</div>
  <label class="search">${icon('search',18)}<input id="guest-search" type="search" aria-label="Ürün ara" placeholder="Ürün ara…" value="${e(query)}"/></label>
  <div class="category-tabs">${groups.map(g=>button(g,'group:'+g,g===category?'active':'')).join('')}</div>
  <div class="guest-products">${list.map(p=>{
   const available=menu!.products.find(row=>row.id===p.id)!.available;
   const qty=cart.get(p.id)||0;
   return `<article class="guest-product"><div class="product-image${hasPackagingArt(p)?' packaged-drink-image':''}">${productMedia(p)}</div><div class="guest-product-content"><h3>${e(p.name)}</h3><strong>${money(p.price)}</strong><div class="guest-stepper">${qty?button('−','minus:'+p.id):''}${qty?`<span>${qty}</span>`:''}${button(available?(qty?'+':'Sepete Ekle'):'Tükendi','add:'+p.id,'button primary',!available)}</div></div></article>`;
  }).join('')||'<p>Bu aramada ürün bulunamadı.</p>'}</div></section>
  <section id="guest-basket" class="guest-panel"><h2>Sepetim</h2>${rows.map(({p,qty})=>`<div class="guest-cart-line"><span>${qty} × ${e(p.name)}</span><strong>${money(qty*p.price)}</strong></div>`).join('')||'<p>Henüz ürün seçmedin.</p>'}
  ${rows.length?`<div class="guest-cart-line"><strong>Toplam</strong><strong>${money(total)}</strong></div>${isPickup?`<fieldset class="pickup-payment"><legend>Ödeme yöntemi</legend><label><input type="radio" name="pickup-payment" checked> Teslim alırken kasada öde</label><label class="muted"><input type="radio" name="pickup-payment" disabled> Telefondan kartla öde</label><small class="muted">Sanal POS bağlanınca açılır.</small></fieldset>`:'<p class="muted">Sipariş kasaya iletilir. Bu ekrandan ödeme alınmaz.</p>'}${profile?button(isPickup?'Gel-Al Siparişini Gönder':'Siparişi Gönder','submit','button primary wide',menu.acceptingOrders===false):button('Üye Ol ve Devam Et','profile','button primary wide')}`:''}${promo}</section>
  ${units?button(`Sepetim · ${units} adet · ${money(total)}`,'basket','button primary guest-bottom'):''}`;
  if(menu.acceptingOrders===false&&!current)main='<p role="status" class="guest-error">Kasa şu an bağlantıda değil. Menüyü inceleyebilirsin; sipariş için lütfen görevliye danış.</p>'+main;
   }
 if(error&&menu)main=`<p class="guest-error" role="alert">${e(error)}</p>`+main;
 if(!isKey&&!isPickup){
  main=pickupStart()+`<section class="guest-panel"><h2>${browsing?'Masadan sipariş ver':'Masa QR kodunu okut'}</h2><p>${browsing?'Masadan sipariş vermek için masandaki QR kodunu okut.':'İlk kullanımda masanın üzerindeki QR kodunu kullan. Kafe bu telefonda hatırlanır.'}</p>${button('QR Kodunu Okut','scan','button primary wide')}</section>`;
  if(browsing){
   const list=products.filter(p=>categoryMatches(p,category)&&p.name.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr').trim()));
   main+=`<section class="guest-menu"><div class="guest-section-head"><h2>Menü</h2>${browsing.browseKey?button('Menüyü Yenile','refresh','button secondary',loading):''}</div>
    ${!savedFresh?`<p class="muted" role="status">${loading?'Güncel menü yükleniyor…':'Son görülen menü. Fiyat ve stok siparişten önce güncellenir.'}</p>`:''}
    <label class="search">${icon('search',18)}<input id="guest-search" type="search" aria-label="Ürün ara" placeholder="Ürün ara…" value="${e(query)}"/></label>
    <div class="category-tabs">${groups.map(g=>button(g,'group:'+g,g===category?'active':'')).join('')}</div>
    <div class="guest-products">${list.map(p=>`<article class="guest-product"><div class="product-image${hasPackagingArt(p)?' packaged-drink-image':''}">${productMedia(p)}</div><div class="guest-product-content"><h3>${e(p.name)}</h3><strong>${money(p.price)}</strong></div></article>`).join('')||'<p>Bu aramada ürün bulunamadı.</p>'}</div></section>`;
  }
 }
 const tracking=isPickup?`<div data-pickup-activity aria-live="polite">${pickupActivityContent()}</div>`:'';
 root.innerHTML=welcome+`<main class="guest-shell guest-main">${tools}${isPickup?`<div data-pickup-notifications>${pushCard()}</div>`:''}${tracking}${main}</main>`;
}
async function loadMenu(){
 if(!isKey&&!isPickup){loading=!!savedCafe?.browseKey;render();await loadSavedCafe();return;}
 loading=true;render();
 try{
  if(isPickup){
   const value=await guestRequest<Omit<GuestMenu,'table'>>('cafe2_pickup_menu',{p_key:pickupKey});
   menu={...value,table:0};
   rememberPickupIfFirst(pickupKey);
   document.title=value.name+' · Gel-Al';
   document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content',value.name);
  }else{menu=await guestRequest<GuestMenu>('cafe2_guest_menu',{p_key:key});saveCafe(menu);}
  error='';
 }
 catch(err){error=msg(err);}
 finally{loading=false;render();if(menu&&showPickupSetup){showPickupSetup=false;installGuide();}void loadCampaign();}
}
async function checkStatus(){
 if(!current?.status||current.status!=='waiting'||document.hidden)return;
 const id=current.id;
 try{
  const status=await guestRequest<GuestOrderStatus|null>('cafe2_guest_status',{p_key:key,p_id:id});
  if(status&&current?.id===id&&status!==current.status){current.status=status;remember();render();void loadCampaign();}
 }catch{/* Keep waiting; an intermittent connection is not a rejection. */}
}
async function submitPickup(withDiscount=false){
 if(!profile){showProfile();return;}
 if(sending||!menu)return;
 if(!pickupDraft){
  const {rows,total}=totals();
  if(!rows.length||menu.acceptingOrders===false)return;
  if(withDiscount&&(!campaign||campaign.rewards<1||campaign.rewardProductId&&!rows.some(r=>r.p.id===campaign?.rewardProductId)))return;
  pickupDraft={id:crypto.randomUUID(),shop:pickupKey,profileId:profile.id,items:rows.map(({p,qty})=>({productId:p.id,qty})),total,date:Date.now(),
    ...(withDiscount&&campaign?{proof:campaign.proof,net:quote(rows,campaign.percent,campaign.rewardProductId)}:{})};
  storePickup(pickupDraft);
 }
 const d=pickupDraft,details=profile.details;
 sending=true;error='';render();
 try{
  const receipt=await guestRequest<PickupReceipt>('cafe2_pickup_submit',{p_key:pickupKey,p_id:d.id,p_items:d.items,p_total:d.total,
    p_first:details.first,p_last:details.last,p_phone:details.phone,...(d.proof?{p_proof:d.proof,p_net:d.net}:{})});
  finishPickup(d,receipt);window.scrollTo(0,0);syncPushInBackground();
 }catch(err){
  error=msg(err);
  if(['22023','55000'].includes((err as {code?:string})?.code||'')){
   if(!cart.size)cart=new Map(d.items.map(i=>[i.productId,i.qty]));
   pickupDrafts=pickupDrafts.filter(x=>x.id!==d.id);pickupDraft=null;
   try{localStorage.setItem(pickupDraftKey,JSON.stringify(pickupDrafts));}catch{/* Keep the current session working. */}
   if((err as {code?:string}).code==='55000')menu.acceptingOrders=false;
  }
 }finally{sending=false;render();if(d.receipt)void loadCampaign();}
}
async function submit(withDiscount=false){
 if(isPickup){await submitPickup(withDiscount);return;}
 if(!isKey)return;
 if(!current&&!profile){showProfile();return;}
 if(sending||!menu||current?.status||(!current&&menu.acceptingOrders===false))return;
 if(!current){
  const {rows,total}=totals();if(!rows.length||!profile)return;
  if(withDiscount&&(!campaign||campaign.rewards<1||!profile||campaign.rewardProductId&&!rows.some(r=>r.p.id===campaign?.rewardProductId)))return;
  const discount=withDiscount&&campaign?{rate:campaign.percent,total:quote(rows,campaign.percent,campaign.rewardProductId),proof:campaign.proof,free:!!campaign.rewardProductId}:undefined;
  current={id:crypto.randomUUID(),total,profileId:profile?.id,date:Date.now(),discount,member:{...profile.details},isMember:true,items:rows.map(({p,qty})=>({productId:p.id,qty}))};
  remember();
 }
 const order=current;
 sending=true;error='';render();
 try{
  const member=order.member;if(!member)return;
  order.status=await guestRequest<GuestOrderStatus>(order.discount?'cafe2_guest_submit_discounted':'cafe2_guest_submit_member',{
   p_key:key,p_id:order.id,p_items:order.items,p_total:order.total,
   p_first:member.first,p_last:member.last,p_phone:member.phone,
   ...(order.discount?{p_percent:order.discount.rate,p_discounted_total:order.discount.total,p_proof:order.discount.proof}:{})
  });
  delete order.member;
  if(order.discount)campaign=null;
  cart.clear();remember();
 }catch(err){
  error=msg(err);
  if((err as {code?:string})?.code==='55000'){current=null;remember();menu.acceptingOrders=false;}
  if((err as {code?:string})?.code==='22023'){current=null;remember();if(/fiyat|kampanya|indirim/i.test(error)){const reason=error;campaign=null;await loadMenu();error=reason;}}
 }finally{sending=false;render();}
}
root.addEventListener('click',ev=>{
 const target=(ev.target as HTMLElement).closest<HTMLButtonElement>('[data-guest]');
 if(!target||target.disabled)return;
 const action=target.dataset.guest!;
 if(action==='install'){
  void requestInstallation().then(outcome=>{
   if(outcome==='instructions'){
    if(isKey){const clean=new URL(appUrl);clean.searchParams.set('kur','1');location.assign(clean.href);}
    else installGuide();
   }
  }).catch(installGuide);
 }else if(action==='profile')showProfile();
 else if(action==='push-on'||action==='push-off'||action==='push-retry')void setPickupPush(action);
 else if((action==='pickup-reconnect'||action==='pickup-link')&&!isPickup&&!isKey){
  const form='<form id="pickup-reconnect-form"><label class="field">Gel-Al bağlantısı<input name="link" type="url" inputmode="url" required /></label><button type="submit" class="button primary wide">Menüyü Aç</button><p class="form-error" role="alert"></p></form>';
  const camera=action==='pickup-reconnect';
  guestDialog('Gel-Al Menüsünü Bağla',(camera?'<video autoplay muted playsinline class="guest-scan-video"></video><p role="status">Kamera açılıyor…</p>':'<p>İşletmenin verdiği Gel-Al bağlantısını yapıştır.</p>')+form);
  if(camera)void import('./pwa/guest-scan.ts').then(m=>{if(dialog.open&&dialog.querySelector('video'))return m.scanPickupInstall(dialog,base);});
 }
 else if(action==='scan'){
  guestDialog('Masa QR Kodunu Okut','<video autoplay muted playsinline class="guest-scan-video"></video><p role="status">Kamera açılıyor…</p>');
  void import('./pwa/guest-scan.ts').then(m=>{if(dialog.open&&dialog.querySelector('video'))return m.scanTable(dialog,base);});
 }else if(action.startsWith('add:')){
  if(current||pickupDraft)return;
  const id=action.slice(4),count=cart.get(id)||0;
  if(!menu?.products.find(p=>p.id===id&&p.available)||count>=20)return;
  if(!count&&cart.size>=25){error='Bir siparişte en fazla 25 farklı ürün seçebilirsin.';render();return;}
  cart.set(id,count+1);error='';render();
 }else if(action.startsWith('minus:')){
  const id=action.slice(6),count=cart.get(id)||0;if(count<=1)cart.delete(id);else cart.set(id,count-1);render();
 }else if(action.startsWith('group:')){category=action.slice(6);render();}
 else if(action==='pickup-menu')document.getElementById('pickup-menu')?.scrollIntoView({behavior:'smooth',block:'start'});
 else if(action==='refresh')void loadMenu();
 else if(action==='submit')void submit();
 else if(action==='submit-discount')void submit(true);
 else if(action==='campaign-refresh')void loadCampaign();
 else if(action==='pickup-archive'&&isPickup)showPickupArchive();
 else if(action==='status')void (isPickup?pickupStatus():checkStatus());
 else if(action==='new'&&!isPickup){current=null;remember();cart.clear();error='';render();void loadCampaign();}
 else if(action==='basket')document.getElementById('guest-basket')?.scrollIntoView({behavior:'smooth'});
});
root.addEventListener('input',ev=>{
 const input=ev.target as HTMLInputElement;
 if(input.id!=='guest-search')return;
 query=input.value;render();document.querySelector<HTMLInputElement>('#guest-search')?.focus();
});
document.title=isPickup?'Troçki Kafe · Gel-Al':'Troçki Kafe · Müşteri Menüsü';
registerInstallation();
window.addEventListener('appinstalled',render);
window.addEventListener('hashchange',()=>location.reload());
if(!isKey&&!isPickup&&!isInstalled()&&new URLSearchParams(location.search).get('kur')==='1')installGuide();
void loadMenu();
if(isPickup){void pickupStatus();syncPushInBackground();}
setInterval(()=>void (isPickup?pickupStatus():checkStatus()),4500);

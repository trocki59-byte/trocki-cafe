import {pickupShopUrl,validPickupKey,type PickupOrder,type PickupStep} from './data/pickup.ts';
import {guestMenuUrl,type GuestOrder} from './data/guest.ts';
import {categoryMatches,packageTabs,hasPackagingArt,productMedia} from './ui/product-media.ts';
import {detailedStaffReport} from './domain/staff-reports.ts';
import {makeDeviceQr,readDeviceQr} from './pwa/device-qr.ts';
import {staffPhotoJpeg} from './pwa/staff-photo.ts';
import {categoryIcon} from './domain/catalog.ts';
import {isInstalled,requestInstallation,registerInstallation} from './pwa/install.ts';
import {CafeClient,readConnection,saveConnection} from './data/client.ts';
import {BusinessClient,companyMode,cashierTerminal,type CompanyInfo,type SetupStaff} from './data/business.ts';
import {categories,money,paid,total,remainingBalance,parseMoney,maxStock,type View,type Action,type Product,type Bill,type Role} from './domain/bill.ts';
import {icon,escape as e} from './ui/icons.ts';
import {businessDate,productSalesForDate} from './domain/product-sales.ts';
const business=companyMode?new BusinessClient():null;
const cashierTerminalUrl=location.pathname+'?kasa=1';
const directStaffCode=business?readDeviceQr(location.href):null;
if(directStaffCode&&location.hash)history.replaceState(null,'',location.pathname+location.search);
let staffCardEpoch=0;
const client=business||new CafeClient();const app=document.querySelector<HTMLDivElement>('#app')!;const modal=document.querySelector<HTMLDialogElement>('#modal')!;
let view:View|null=null,page='tables',selected=3,category='Tümü',search='',filter='all',busy=false,online=false,lastSync='',loginError='';
let loginEmail='',loginMessage='';
let syncingOffline=false,offlineError='',lastPresence=0;
let deviceToken=new URLSearchParams(location.hash.slice(1)).get('device_login')||'';
if(deviceToken)history.replaceState(null,'',location.pathname+location.search);
let cart:Record<string,{qty:number;note:string}>={},counterCart:typeof cart={};
const activeCart=()=>page==='counter'?counterCart:cart;
const salePlace=(table:number|null)=>table===null?'Tezgâh':`Masa ${table}`;
function draftTotalFor(draft:typeof cart){return Object.entries(draft).reduce((sum,[id,x])=>sum+(view?.products.find(p=>p.id===id)?.price||0)*x.qty,0);}
let salesDate='';
const roleNames:Record<Role,string>={manager:'Yönetici',cashier:'Kasiyer',waiter:'Garson'};
const staffRoleTag=(role:Role|undefined,historical=false)=>role&&roleNames[role]?`<span class="staff-role-tag"${historical?' title="Güncel unvan"':''}>${roleNames[role]}</span>`:'';
const staffNameLine=(name:string,role:Role|undefined,historical=false)=>`<span class="staff-name-line"><strong>${e(name)}</strong>${staffRoleTag(role,historical)}</span>`;
const knownStaffRole=(id:string)=>view?.staff.id===id?view.staff.role:view?.members.find(m=>m.id===id)?.role;
let theme=localStorage.getItem('trocki-cafe-theme')||'light';document.documentElement.dataset.theme=theme;
function toast(message:string,error=false){const t=document.querySelector<HTMLDivElement>('#toast')!;t.textContent=message;t.className=error?'show error':'show';setTimeout(()=>t.classList.remove('show'),5000);}
function billAt(n:number){return view?.bills.find(b=>b.table===n&&!b.closedAt);}
const canPay=()=>view?.staff.role!=='waiter';
const canCounter=()=>Boolean(business&&view&&canPay());
const btn=(label:string,act:string,cls='button',ico='',extra='')=>`<button type="button" class="${cls}" data-action="${act}" ${extra}>${ico?icon(ico):''}${label}</button>`;
function installButton(classes='install-button'){const ready=isInstalled();return `<button type="button" class="${classes} ${ready?'is-installed':''}" data-action="install-app" aria-label="${ready?'Uygulama modunda açık':'Uygulamayı Yükle'}" ${ready?'disabled':''}>${icon('install',18)}<span data-install-label>${ready?'Uygulama modunda açık':'Uygulamayı Yükle'}</span></button>`;}
const businessInstallUrl='https://trocki59-byte.github.io/trocki-cafe/isletme/?kur=1';
const businessInstallImage=import.meta.env.BASE_URL+'icons/Trocki_Kafe_Telefon_Kurulum_QR.png';
function businessInstallSteps(){return `<div class="install-instructions">
<section><h3>iPhone</h3><p>Safari’de <strong>Paylaş → Ana Ekrana Ekle → Ekle</strong>. “Web Uygulaması Olarak Aç” seçeneği varsa açık bırak.</p></section>
<section><h3>Android</h3><p>Chrome’da <strong>Uygulamayı Yükle</strong> düğmesine bas. Düğme çıkmazsa Chrome menüsünden <strong>Ana ekrana ekle → Yükle</strong>’yi seç.</p></section>
</div><p>Kurulumdan sonra uygulamayı ana ekran simgesinden aç. <strong>Mevcut işletmeye bağlan</strong> bölümünde yöneticinin sana verdiği kişisel cihaz QR’ını okut.</p>`;}
function businessInstallQr(){showModal(`<h2>Telefon Kurulum QR’ı</h2><p>Çalışanlar bunu telefonun normal kamerasıyla okutabilir. Bu QR uygulamayı açar; işletmeye giriş hakkı vermez.</p><img src="${businessInstallImage}" alt="Troçki Kafe telefon kurulum QR kodu" style="display:block;width:min(100%,440px);height:auto;margin:0 auto 1rem"/><div class="button-row"><a class="button secondary" download href="${businessInstallImage}">QR Görselini İndir</a><a class="button secondary" href="${businessInstallUrl}">Kurulum Sayfası</a></div>`);}
function installationCard(){return `<section class="surface install-card"><div class="install-card-icon">${icon('install',28)}</div><div><h2>Bilgisayar ve telefona kurun</h2><p>Aynı tasarım, aynı hesabınız ve aynı veritabanı. Uygulama masaüstü veya ana ekran simgesinden kendi penceresinde açılır.</p><div class="button-row">${installButton('button primary')}${btn('Kurulum Adımları','install-help','button secondary','book')}${business?btn('Telefon Kurulum QR’ı','business-install-qr','button secondary'):''}</div><p class="muted footnote">Sipariş ve ödeme işlemleri için internet bağlantısı gerekir.</p></div></section>`;}
function installationHelp(){if(business){showModal(`<h2>Kafe İşletme’yi yükle</h2><p><strong>Bilgisayar:</strong> Chrome veya Edge’de Uygulamayı Yükle’ye bas.</p>${businessInstallSteps()}`);return;}showModal(`<span class="eyebrow">TROÇKİ-CAFE • KURULUM</span><h2>Her cihazda aynı kafe.</h2><p class="muted">Windows bilgisayar ve Android telefonlarda Chrome veya Edge ile bu adresi açın.</p><div class="install-instructions"><section><h3>Bilgisayar</h3><p>Uygulamadaki <strong>Uygulamayı Yükle</strong> düğmesine basın. Tarayıcının kurulum penceresi açılırsa <strong>Yükle</strong> ile onaylayın. Düğme istem açmıyorsa adres çubuğundaki yükleme simgesini veya tarayıcı menüsündeki uygulama yükleme seçeneğini kullanın.</p></section><section><h3>Android telefon</h3><p>Chrome’da <strong>Uygulamayı Yükle</strong> düğmesini kullanın veya tarayıcı menüsünden <strong>Uygulamayı yükle / Ana ekrana ekle</strong> seçeneğini açın. Ardından telefonun kurulum onayını verin.</p></section><section><h3>iPhone / iPad</h3><p>Safari’de <strong>Paylaş → Ana Ekrana Ekle</strong> seçeneğini kullanın.</p></section></div><p class="muted footnote">Kurulumdan sonra ilk girişi ana ekran simgesinden yapın. Tek kullanımlık cihaz kodu varsa onu kullanın; diğer personel kayıtlı e-posta adresiyle bağlantı isteyebilir. Aynı Supabase veritabanı kullanılır; veriler yeniden oluşturulmaz. İnternet bağlantısı gerekir.</p>`);}
function cashierEntryLink(){
 return business&&view&&!cashierTerminal&&view.staff.role!=='waiter'?`<a href="${e(cashierTerminalUrl)}" target="_blank" rel="noopener" class="button secondary">Kasiyer Ekranını Aç</a>`:'';
}
function cashierSelectList(){
 const rows=business?.cashierProfiles()||[];
 return rows.length?`<div class="button-row terminal-cashiers">${rows.map(p=>`<div class="terminal-cashier-row">${view?staffAvatar(p.id,false,p.name):''}${btn(e(p.name)+(p.id===view?.staff.id?' (Aktif)':''),`switch-cashier:${e(p.id)}`,'button secondary','',p.id===view?.staff.id?'disabled':'')}${staffRoleTag('cashier')}</div>`).join('')}</div>`:'';
}
function cashierJoinForm(){
 return `<form id="cashier-terminal-join" class="terminal-join"><label class="field">Kasiyer cihaz kodu<input name="code" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="64"/></label><button class="button primary" type="submit">Kasiyeri Bu Kasaya Bağla</button><p class="muted footnote">Her kasiyer, yöneticinin verdiği kodu yalnızca ilk bağlantıda kullanır.</p><p class="form-error" role="alert"></p></form>`;
}
function cashierSwitchControls(){
 return cashierTerminal&&view?`<span class="staff-terminal-identity">${staffAvatar(view.staff.id,false,view.staff.name)}<span class="staff-terminal-title"><span class="staff-terminal-name">${e(view.staff.name)}</span>${staffRoleTag(view.staff.role)}</span></span>${btn('Kasiyer Değiştir','cashier-switch','button secondary','user')}`:'';
}
function verifyShiftReady(){
 if(business?.offlineSales().length){toast('Kasiyer değiştirmeden önce bekleyen nakit kayıtlarını aktarın.',true);return false;}
 if(busy||client.pending){toast('Önce bekleyen işlemi tamamlayın.',true);return false;}
 if(Object.keys(cart).length||Object.keys(counterCart).length){toast('Kasiyer değiştirmeden önce açık sepeti tamamlayın veya boşaltın.',true);return false;}
 return true;
}
function header(){return `<header class="topbar"><div class="breadcrumb"><b class="business-name">${e(view?.companyName||"İşletme")}</b> <span>/</span> <strong>${({tables:'Masa Yönetimi',counter:'Tezgâh Satışı',products:'Ürün Yönetimi',reports:'Satış Raporları',settings:'Ayarlar',setup:'Kurulum Rehberi'} as Record<string,string>)[page]}</strong></div><div class="top-right">${cashierSwitchControls()}${guestQueueReady()?'<button type="button" class="button secondary" data-action="pickup-queue">Gel-Al Siparişleri<span data-pickup-count hidden></span></button>':''}${guestQueueReady()?`<button type="button" class="button secondary guest-queue-button" data-action="guest-queue">QR Siparişler<span data-guest-count hidden></span></button>`:''}${business&&view&&!cashierTerminal?`<span class="staff-phone-avatar">${staffAvatar(view.staff.id,true)}</span>`:''}${installButton()}<span class="date">${new Intl.DateTimeFormat('tr-TR',{day:'numeric',month:'long',weekday:'long'}).format(new Date())}</span><span class="connection ${online?'connected':'offline'}">${icon(online?'check':'refresh',14)} ${client.isDemo?'Deneme modu':business&&!view?'Cihaz bekleniyor':online?'Bağlı':'Bağlantı yok'}</span></div></header>`;}
function sidebar(){return `<aside class="sidebar"><a class="brand" href="#" aria-label="Troçki-Cafe ana sayfa"><span class="brand-mark"><img src="${import.meta.env.BASE_URL}app-icon.png?v=lettered-cup" alt=""/></span><span>Troçki<span class="brand-dash">-Cafe</span><small>KAFE YÖNETİMİ</small></span></a><div class="nav-label">ÇALIŞMA ALANI</div><nav aria-label="Ana menü">${[['tables','Masalar','tables'],...(canCounter()?[['counter','Tezgâh Satışı','receipt']]:[]),['products','Ürünler','products'],...(canPay()?[['reports','Raporlar','reports']]:[]),['settings','Ayarlar','settings']].map(([id,label,ico])=>btn(label,`nav:${id}`,`nav-item ${page===id?'active':''}`,ico)).join('')}</nav><div class="sidebar-bottom"><div class="help-card">${icon('book',23)}<strong>Birlikte çalışın</strong><p>Kasa ve garson telefonlarını aynı sisteme bağlayın.</p>${btn('Kurulum Rehberi','nav:setup','help-link')}</div><div class="profile">${staffAvatar(view?.staff.id)}${view?staffNameLine(view.staff.name,view.staff.role):'<span><strong>Personel Girişi</strong><small>Hesabınıza giriş yapın</small></span>'}${!client.isDemo&&(!business||view&&view.staff.role!=='manager')?btn('','logout','icon-button','logout','aria-label="Çıkış yap"'):''}</div></div></aside>`;}
function demoBanner(){return client.isDemo?`<div class="demo-banner"><span><strong>Deneme alanı</strong> <span class="demo-detail">· Örnek veriler bu cihazda saklanır. Ortak sistem henüz bağlı değil.</span></span>${btn('Ortak sisteme bağlan','nav:setup','text-button')}</div>`:'';}
function heading(title:string,sub:string,actions=''){return `<div class="page-heading"><div><h1>${title}</h1><p>${sub}</p></div><div class="heading-actions">${actions}</div></div>`;}
function stats(){const open=view!.bills.filter(b=>!b.closedAt);const occupied=open.length;return `<div class="stats">${[['tables','Toplam Masa',String(view!.tableCount),'Tüm servis alanı','neutral'],['coffee','Dolu Masa',String(occupied),'Servis devam ediyor','green'],['check','Boş Masa',String(view!.tableCount-occupied),'Yeni misafirlere hazır','blue'],['receipt','Açık Hesap',money(open.reduce((s,b)=>s+remainingBalance(b),0)),`${occupied} masanın kalan bakiyesi`,'amber']].map(([ico,label,value,sub,color])=>`<div class="stat"><div><span>${label}</span><strong>${value}</strong><small>${sub}</small></div><span class="stat-icon ${color}">${icon(ico,23)}</span></div>`).join('')}</div>`;}
let companyLogoCache:{key:string;src:string}|null=null;
let companyLogoPending='';
function companyLogoKey(){
 const version=view?.companyLogoVersion;
 return business&&view&&version&&/^[a-f0-9]{64}$/.test(version)?view.staff.id+':'+version:'';
}
function isMolaCafe(){return Boolean(business&&view?.companyName?.trim().normalize('NFKC').toLocaleLowerCase('tr').replace(/é/g,'e')==='mola cafe');}
function companyLogoSource(){
 const key=companyLogoKey();
 if(key)return companyLogoCache?.key===key?companyLogoCache.src:'';
 if(!business||view?.companyLogoVersion==='none')return '';
 return isMolaCafe()?import.meta.env.BASE_URL+'images/mola-cafe-doga.jpg':'';
}
function companyLogoImage(src:string){return src?`<img src="${e(src)}" alt="${e(view?.companyName||'Şirket')} amblemi"/>`:'';}
function companyEmblem(fullWidth=false){
 if(!business||!view)return '';
 const src=companyLogoSource();
 return `<div class="mola-cafe-frame${fullWidth?' mola-cafe-frame--landscape':''}" data-company-logo-display ${src?'':'hidden'}>${companyLogoImage(src)}</div>`;
}
async function paintCompanyLogo(){
 const key=companyLogoKey();
 if(!business||!key){companyLogoCache=null;return;}
 if(companyLogoCache?.key===key||companyLogoPending===key)return;
 companyLogoPending=key;
 try{
  const photo=await business.readCompanyLogo();
  if(key!==companyLogoKey()||typeof photo!=='string'||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo))return;
  companyLogoCache={key,src:photo};
  document.querySelectorAll<HTMLElement>('[data-company-logo-display]').forEach(el=>{el.innerHTML=companyLogoImage(photo);el.hidden=false;});
 }catch{/* Logo availability never blocks point-of-sale screens. */}
 finally{if(companyLogoPending===key)companyLogoPending='';}
}
let guestOrders:GuestOrder[]=[];
let guestQueueOwner='',guestQueueBusy=false;
let guestQueueError='';
function guestQueueReady(){return Boolean(business&&view&&canPay());}
function guestCustomerLabel(order:GuestOrder){
 if(order.discountPercent&&order.discountedTotal!=null)return `<span class="status-tag">${order.freeReward?'Üye hediyesi':'Üye indirimi %'+order.discountPercent} · ${money(order.discountedTotal)}</span>`;
 if(order.customerMatch==='registered')return '<span class="status-tag">Kayıtlı müşteri</span>';
 if(order.customerMatch==='new')return '<span class="status-tag">İlk kayıtlı sipariş</span>';
 return '';
}
function guestQueueContent(){
 if(guestQueueError)return `<p class="muted" role="status">${e(guestQueueError)}</p>`;
 if(!guestOrders.length)return '<p class="muted">Bekleyen QR siparişi yok.</p>';
 return `<div class="guest-inbox">${guestOrders.map(o=>`<article class="guest-inbox-card"><div class="section-top"><h3>Masa ${o.table}</h3><strong>${money(o.total)}</strong></div>${guestCustomerLabel(o)}<ul>${o.items.map(x=>`<li>${x.qty} × ${e(x.name)}${x.note?` <small>(${e(x.note)})</small>`:''}</li>`).join('')}</ul><div class="button-row">${btn('Adisyona Ekle',`guest-accept:${e(o.id)}`,'button primary')}${btn('Reddet',`guest-reject:${e(o.id)}`,'button secondary')}</div></article>`).join('')}</div>`;
}
function paintGuestQueue(){
 document.querySelectorAll<HTMLElement>('[data-guest-count]').forEach(el=>{el.hidden=!guestOrders.length;el.textContent=' · '+guestOrders.length;});
 document.querySelectorAll<HTMLElement>('[data-guest-pending]').forEach(el=>{el.hidden=!guestOrders.length;});
 document.querySelectorAll<HTMLElement>('[data-guest-queue-content]').forEach(el=>{
  const html=guestQueueContent();if(el.dataset.queueState!==html){el.innerHTML=html;el.dataset.queueState=html;}
 });
}
async function refreshGuestQueue(){
 const owner=guestQueueReady()?view!.staff.id:'';
 if(!owner||guestQueueOwner!==owner){guestQueueOwner=owner;guestOrders=[];guestQueueError='';paintGuestQueue();}
 if(!owner||guestQueueBusy||!business||document.hidden)return;
 guestQueueBusy=true;
 try{const queue=await business.readGuestQueue();if(view?.staff.id!==owner)return;guestOrders=queue;guestQueueError='';}
 catch{if(view?.staff.id===owner)guestQueueError='QR siparişlerine şu an ulaşılamıyor.';}
 finally{guestQueueBusy=false;paintGuestQueue();}
}
let pickupOrders:PickupOrder[]=[];
let pickupOwner='',pickupReading=false,pickupWorking=false,pickupError='';
function paintPickupQueue(){
 const rows=pickupOrders;
 const home=document.querySelector<HTMLElement>('[data-pickup-home]');
 if(home){
  const fresh=rows.filter(o=>o.status==='waiting').slice(-3).reverse();
  const html=fresh.length?`<div class="section-top"><h2>Yeni Gel-Al Siparişi</h2>${btn('Gel-Al Siparişlerini Aç','pickup-queue','button secondary')}</div>
   ${fresh.map(o=>`<div class="pickup-home-order"><div><strong>${e(o.name)}</strong><small>${o.items.map(i=>i.qty+' × '+e(i.name)).join(', ')}</small></div><strong>${money(o.total)}</strong></div>`).join('')}`:'';
  home.hidden=!html;
  if(home.dataset.queueState!==html){home.innerHTML=html;home.dataset.queueState=html;}
 }
 document.querySelectorAll<HTMLElement>('[data-pickup-count]').forEach(el=>{el.hidden=!rows.length;el.textContent=' · '+rows.length;});
 const content=modal.querySelector<HTMLElement>('[data-pickup-content]');if(!content)return;
 const labels={waiting:'Yeni sipariş',preparing:'Hazırlanıyor',ready:'Teslime hazır',delivered:'Teslim edildi',expired:'Süresi doldu',cancelled:'İptal edildi'};
 const controls=(o:PickupOrder)=>{
  const action=(label:string,step:PickupStep,primary=false)=>btn(label,`pickup-step:${e(o.id)}:${step}`,'button '+(primary?'primary':'secondary'),'',pickupWorking?'disabled':'');
  const deliver=o.total?action('Nakit Alındı ve Teslim Et','cash',true)+action('Kart (Fiziksel POS) ve Teslim Et','card'):action('Ücretsiz Teslim Et','gift',true);
  return deliver+(o.status==='ready'?'':action('Hazır','ready'))+action('İptal Et','cancel');
 };
 const html=(pickupError?`<p role="status">${e(pickupError)}</p>`:'')+(rows.length?`<div class="guest-inbox">${rows.map(o=>`<article class="guest-inbox-card">
  <div class="section-top"><h3>${e(o.name)}</h3><strong>${money(o.total)}</strong></div>
  <p>${e(o.code)} · ${labels[o.status]}</p><ul>${o.items.map(x=>`<li>${x.qty} × ${e(x.name)}${x.price===0?' · Hediye':''}</li>`).join('')}</ul>
  <div class="button-row">${controls(o)}</div></article>`).join('')}</div>`:'<p>Bekleyen gel-al siparişi yok.</p>');
 if(content.dataset.queueState!==html){content.innerHTML=html;content.dataset.queueState=html;}
}
async function refreshPickupQueue(){
 const owner=guestQueueReady()?view!.staff.id:'';
 if(pickupOwner!==owner){pickupOwner=owner;pickupOrders=[];pickupError='';paintPickupQueue();}
 if(!owner||pickupReading||!business||document.hidden)return;
 pickupReading=true;
 try{const rows=await business.pickupQueue();if(owner===view?.staff.id){pickupOrders=rows;pickupError='';}}
 catch{if(owner===view?.staff.id)pickupError='Gel-al siparişlerine şu an ulaşılamıyor.';}
 finally{pickupReading=false;paintPickupQueue();}
}
async function pickupSettings(enabled?:boolean){
 if(!business||view?.staff.role!=='manager')return;
 const id=view.staff.id;
 const cfg=await business.pickupSettings(enabled);
 if(view?.staff.id!==id||view.staff.role!=='manager')return;
 const base=new URL(import.meta.env.BASE_URL,document.baseURI).href;
 const code=cfg.enabled&&cfg.key&&validPickupKey(cfg.key)?cfg.key:null;
 const link=code?pickupShopUrl(base,code):'';
 const install=code?pickupShopUrl(base,code,true):'';
 let image='';
 if(install){
  try{
   const {default:qrcode}=await import('qrcode-generator');
   const qr=qrcode(0,'M');qr.addData(install);qr.make();image=qr.createDataURL(7,28);
  }catch{/* The install link still works if QR rendering is unavailable. */}
 }
 if(view?.staff.id!==id||view.staff.role!=='manager')return;
 const cafe=e(view.companyName||'Troçki Kafe');
 if(modal.open)modal.close();
 showModal(`<h2>Gel-Al Ayarları</h2>
 <p>${cfg.enabled?'Gel-al açık. Müşteriler kafenin adını uygulamada arayabilir.':'Gel-al kapalı. Kafe müşteri aramasında listelenmez.'}</p>
 <p class="muted">Müşteri siparişini adına alır. Şu anda ödeme teslimde. Telefonda kart seçeneği ancak sanal POS bağlanınca kullanılabilir.</p>
 ${image?`<section class="guest-qr-print pickup-install-qr"><h3>${cafe} · Gel-Al Kurulum QR’ı</h3>
 <img src="${image}" alt="${cafe} Gel-Al kurulum QR kodu" />
 <p>Telefon kamerasıyla okut. Açılan sayfadan uygulamayı ana ekranına ekle.</p></section>`:''}
 ${install?`<div class="button-row pickup-install-actions"><a class="button secondary" href="${e(install)}" target="_blank" rel="noopener noreferrer">Kurulum Sayfasını Aç</a>${image?btn('Kurulum QR Kodunu Yazdır','guest-print','button secondary')+`<a class="button secondary" href="${image}" download="gel-al-kurulum-qr.gif">QR’ı İndir</a>`:''}</div>`:''}
 ${link?`<label class="field">Müşteri bağlantısı<input id="pickup-share-link" type="url" value="${e(link)}" readonly></label>
 <div class="button-row">${btn('Bağlantıyı Kopyala','pickup-copy','button secondary')}<a class="button secondary" href="${e(link)}" target="_blank" rel="noopener noreferrer">Müşteri Menüsünü Aç</a></div>`:''}
 ${btn(cfg.enabled?'Gel-Alı Kapat':'Gel-Alı Aç',cfg.enabled?'pickup-off':'pickup-on','button primary')}`);
}
async function stepPickup(id:string,step:PickupStep){
 if(!business||!guestQueueReady()||busy||client.pending||pickupWorking||!/^[a-f0-9-]{36}$/.test(id))return;
 const o=pickupOrders.find(x=>x.id===id);if(!o)return;
 if(step==='cancel'&&!confirm('Bu gel-al siparişi iptal edilsin mi? Ayrılmış stok ve ödül iade edilir.'))return;
 if((step==='cash'||step==='card')&&!confirm(`${money(o.total)} müşteriden alındı ve sipariş teslim edildi mi?`))return;
 pickupWorking=true;busy=true;paintPickupQueue();
 try{
  const status=await business.pickupStep(id,step);
  if(['preparing','ready'].includes(status))o.status=status;else pickupOrders=pickupOrders.filter(x=>x.id!==id);
  toast(status==='delivered'?'Gel-al teslim edildi.':status==='expired'?'Siparişin süresi doldu.':'Gel-al siparişi güncellendi.');
  await refresh(true);void refreshPickupQueue();
 }finally{pickupWorking=false;busy=false;paintPickupQueue();}
}
function guestTableQrButton(){
 return business&&view?.staff.role==='manager'?btn('Masa QR Menüsü',`guest-table-qr:${selected}`,'button secondary'):'';
}
async function guestTableQr(n:number,rotate=false){
 if(!business||view?.staff.role!=='manager'||!Number.isInteger(n)||n<1||n>view.tableCount)return;
 const staff=view.staff.id;
 const code=await business.guestTableCode(n,rotate);
 const url=guestMenuUrl(code);
 const {default:qrcode}=await import('qrcode-generator');
 const qr=qrcode(0,'M');qr.addData(url);qr.make();
 if(view?.staff.id!==staff)return;
 if(modal.open)modal.close();
 showModal(`<section class="guest-qr-print"><h2>${e(view.companyName||'Troçki Kafe')} · Masa ${n}</h2><p>Menüyü açmak ve sipariş vermek için QR kodu okutun.</p><img src="${qr.createDataURL(7,28)}" alt="Masa ${n} sipariş QR kodu" /></section><label class="field">Müşteri bağlantısı<input id="guest-table-url" type="url" readonly value="${e(url)}"/></label><div class="button-row">${btn('Bağlantıyı Kopyala','guest-copy','button secondary')}${btn('QR Kodunu Yazdır','guest-print','button secondary')}<a href="${e(url)}" target="_blank" rel="noopener noreferrer" class="button secondary">Menüyü Aç</a></div><p class="muted footnote">QR kodu bu masaya özeldir. Yenilersen eski kod çalışmaz.</p>${btn('QR Kodunu Yenile',`guest-rotate:${n}`,'button secondary')}`);
}
async function decideGuestOrder(id:string,accept:boolean){
 if(!business||!guestQueueReady()||busy||client.pending||!/^[a-f0-9-]{36}$/i.test(id))return;
 if(!accept&&!confirm('Bu QR siparişini reddetmek istiyor musunuz?'))return;
 busy=true;modal.querySelectorAll<HTMLButtonElement>('[data-action^="guest-accept:"],[data-action^="guest-reject:"]').forEach(b=>b.disabled=true);
 try{
  const status=await business.decideGuestOrder(id,accept);guestOrders=guestOrders.filter(o=>o.id!==id);paintGuestQueue();
  toast(status==='accepted'?'QR siparişi adisyona eklendi.':status==='rejected'?'QR siparişi reddedildi.':'Siparişin süresi dolmuş.');
  await refresh(true);
 }finally{busy=false;modal.querySelectorAll<HTMLButtonElement>('[data-action^="guest-accept:"],[data-action^="guest-reject:"]').forEach(b=>b.disabled=false);}
}
function tablesPage(){return `${isMolaCafe()?'':companyEmblem()}${heading('Masalar','Güzel bir servis, düzenli bir masayla başlar.',(canCounter()?btn('Tezgâh Satışı','nav:counter','button primary','receipt'):'')+btn('Yenile','refresh','button secondary','refresh')+cashierEntryLink()+guestTableQrButton())}${guestQueueReady()?'<section class="surface pickup-home" data-pickup-home aria-live="polite" hidden></section>':''}${guestQueueReady()?`<section class="surface guest-pending" data-guest-pending ${guestOrders.length?'':'hidden'}><h2>Bekleyen QR siparişleri</h2><div data-guest-queue-content></div></section>`:''}${stats()}<div class="workspace"><section class="floor-menu"><div class="section-top"><div><h2>Masa görünümü <span class="count-tag">${view!.tableCount}</span></h2></div><div class="segmented">${[['all','Tümü'],['busy','Dolu'],['free','Boş']].map(([k,l])=>btn(l,`filter:${k}`,filter===k?'chosen':'')).join('')}</div></div><div class="table-grid">${Array.from({length:view!.tableCount},(_,i)=>i+1).filter(n=>filter==='all'||(filter==='busy'?!!billAt(n):!billAt(n))).map(n=>{const b=billAt(n);return `<button type="button" class="table-card ${b?'occupied':'vacant'} ${n===selected?'selected':''}" data-action="table:${n}" aria-label="Masa ${String(n).padStart(2,'0')} ${b?'Dolu':'Boş'}"><div class="table-card-top"><strong>Masa ${String(n).padStart(2,'0')}</strong><span class="status-tag">${b?'Dolu':'Boş'}</span></div><div class="table-drawing">${icon('tables',33)}</div><div class="table-card-bottom">${b?`<strong>${money(remainingBalance(b))}</strong><span>${icon('clock',13)} ${elapsed(b.openedAt)}</span>`:'<span>Sipariş bekleniyor</span><span class="add-hint">+</span>'}</div></button>`;}).join('')}</div><div class="floor-legend"><span><i class="legend-empty"></i>Boş masa</span><span><i class="legend-busy"></i>Dolu masa</span><span><i class="legend-selected"></i>Seçili masa</span></div><div id="menu-section">${catalog(false)}</div></section>${orderPanel()}</div>${Object.keys(cart).length?btn(`Siparişi Gör · ${money(Object.entries(cart).reduce((sum,[id,c])=>sum+(view!.products.find(p=>p.id===id)?.price||0)*c.qty,0))}`,'show-order','mobile-cart','receipt'):''}`;}
function counterPage(){
 return `${heading('Tezgâh Satışı','Masa seçmeden ürün ekleyin, nakit veya kart ödemesini kaydedin.',btn('Masalara Dön','nav:tables','button secondary','tables'))}<div class="workspace"><section class="floor-menu" id="menu-section">${catalog(false)}</section>${orderPanel(true)}</div>${Object.keys(counterCart).length?btn('Sepeti Gör · '+money(draftTotalFor(counterCart)),'show-order','mobile-cart','receipt'):''}`;
}
function elapsed(at:string){const m=Math.max(0,Math.floor((Date.now()-Date.parse(at))/60000));return m<60?`${m} dk`:`${Math.floor(m/60)} sa ${m%60} dk`;}
function stockLabel(p:Product){return p.stock==null?'Stok girilmedi':p.stock===0?'Stok: Tükendi':`Stok: ${p.stock} adet`;}
function stockBadge(p:Product){return `<span class="stock-badge ${p.stock==null?'stock-unset':p.stock===0?'stock-empty':p.stock<=5?'stock-low':''}">${stockLabel(p)}</span>`;}
function catalog(manage:boolean){
 const scoped=view!.products.filter(p=>manage||p.active);
 const packaging=packageTabs(scoped);
 const products=scoped.filter(p=>categoryMatches(p,category)&&p.name.toLocaleLowerCase('tr').includes(search.toLocaleLowerCase('tr')));return `<div class="catalog-head"><div><h2>${manage?'Ürün Kataloğu':'Menüden ekleyin'}</h2><p>${manage?'Fiyatları, ürünleri ve stok miktarlarını yönetin.':page==='counter'?'Tezgâh satışı için ürün seçin.':`Masa ${String(selected).padStart(2,'0')} için bir lezzet seçin.`}</p></div>${manage&&view!.staff.role==='manager'?btn('Yeni Ürün','new-product','button primary','plus'):''}</div><label class="search">${icon('search',19)}<input type="search" id="product-search" placeholder="Ürün ara…" aria-label="Ürün ara" value="${e(search)}"/></label><div class="category-tabs">${['Tümü',...packaging,...categories].map(c=>btn(c,`category:${c}`,category===c?'active':'')).join('')}</div><div class="product-grid ${manage?'manage-grid':''}">${products.map((p,index)=>`<button type="button" class="product-card ${p.active?'':'inactive'}" data-action="${manage&&view!.staff.role==='manager'?'edit':'add'}:${e(p.id)}" ${(manage&&view!.staff.role!=='manager'||!manage&&p.stock===0)?'disabled':''} aria-label="${e(p.name)} ${manage?'düzenle':'ekle'}"><div class="product-image${hasPackagingArt(p)?' packaged-drink-image':''}">${productMedia(p,manage&&index<6)}<span class="product-category">${e(p.category)}</span>${!p.active?'<span class="disabled-tag">Satışa kapalı</span>':''}</div><div class="product-info"><strong>${e(p.name)}</strong>${stockBadge(p)}<div><span>${money(p.price)}</span><span class="product-add">${icon(manage?'edit':'plus',17)}</span></div></div></button>`).join('')||'<div class="empty-state">Aramanıza uygun ürün bulunamadı.</div>'}</div>`;}
function orderPanel(counter=false){const b=counter?undefined:billAt(selected);const draft=Object.entries(counter?counterCart:cart).map(([id,c])=>({p:view!.products.find(p=>p.id===id)!,...c})).filter(c=>c.p);const draftTotal=draft.reduce((s,c)=>s+c.p.price*c.qty,0);return `<aside class="order-panel" id="order-panel"><div class="order-header"><div><span class="eyebrow">${counter?'MASASIZ SATIŞ':'SEÇİLİ MASA'}</span><h2>${counter?'Tezgâh Sepeti':'Masa '+String(selected).padStart(2,'0')}</h2></div><span class="order-badge">${b?'Hesap açık':'Yeni sipariş'}</span></div><div class="order-meta">${icon('receipt',16)} ${b?`Açılış: ${new Date(b.openedAt).toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'})}`:'Birlikte güzel bir mola.'}</div><div class="order-body">${b?`<div class="order-section-label">KAYITLI SİPARİŞLER</div>${b.items.filter(i=>i.qty>0).map(i=>`<div class="order-line"><div class="line-icon">${icon('coffee',19)}</div><div class="line-content"><strong>${e(i.name)}</strong><small>${money(i.price)} / adet</small>${i.note?`<p class="item-note">${e(i.note)}</p>`:''}<div class="stepper">${btn('','item-minus:'+i.id,'','minus',`aria-label="${e(i.name)} azalt" ${view!.staff.role==='waiter'?'disabled':''}`)}<span>${i.qty}</span>${btn('','item-plus:'+i.id,'','plus',`aria-label="${e(i.name)} artır"`)}</div></div><strong class="line-price">${money(i.price*i.qty)}</strong></div>`).join('')}`:''}${draft.length?`<div class="order-section-label draft-label">YENİ EKLENENLER <span>Henüz kaydedilmedi</span></div>${draft.map(c=>`<div class="draft-line"><div class="draft-top"><strong>${e(c.p.name)}</strong><strong>${money(c.p.price*c.qty)}</strong></div><div class="draft-controls"><div class="stepper">${btn('','draft-minus:'+c.p.id,'','minus',`aria-label="Yeni ${e(c.p.name)} azalt"`)}<span>${c.qty}</span>${btn('','add:'+c.p.id,'','plus',`aria-label="Yeni ${e(c.p.name)} artır"`)}</div><input data-note="${e(c.p.id)}" aria-label="${e(c.p.name)} sipariş notu" placeholder="Not ekle…" maxlength="300" value="${e(c.note)}"/></div></div>`).join('')}`:''}${!b&&!draft.length?`<div class="empty-order"><span>${icon('coffee',42)}</span><h3>Bir siparişle başlayalım</h3><p>Menüden seçtiğiniz ürünler<br/>burada görünecek.</p>${btn('Menüyü Göster','show-menu','button secondary','products')}</div>`:''}</div><div class="order-footer">${b?`<div class="summary-row"><span>Hesap toplamı</span><span>${money(total(b))}</span></div>${paid(b)?`<div class="summary-row"><span>Alınan ödeme</span><span>− ${money(paid(b))}</span></div>`:''}`:''}${draft.length?`<div class="summary-row"><span>Yeni sipariş</span><span>${money(draftTotal)}</span></div>`:''}<div class="total-row"><strong>${draft.length?'Toplam':'Kalan hesap'}</strong><strong>${money((b?remainingBalance(b):0)+draftTotal)}</strong></div>${draft.length?btn(`${counter?'Ödeme Al':'Siparişi Kaydet'} · ${money(draftTotal)}`,counter?'counter-pay':'save-order','button primary wide','check',busy||client.pending?'disabled':''):''}${b&&canPay()?btn('Ödeme Al','pay','button '+(draft.length?'secondary':'primary')+' wide','card',busy||draft.length||client.pending?'disabled':''):''}${b&&!canPay()?'<p class="muted footnote">Ödemeyi kasiyer alabilir.</p>':''}<p class="order-footnote">${icon('check',12)} ${client.isDemo?'Deneme · Yalnızca bu cihaz':'Merkezi kayıt · Tüm cihazlarda ortak'}</p></div></aside>`;}
function productSalesReport(today:string){
 const date=salesDate||today;
 const rows=productSalesForDate(view!.bills,date);
 const quantity=new Intl.NumberFormat('tr-TR');
 const units=rows.reduce((s,row)=>s+row.qty,0);
 return `<section class="surface" aria-labelledby="product-sales-title"><h2 id="product-sales-title">Ürün Satışları</h2>
 <p class="muted">Seçilen tarihte kapanan hesaplar sayılır. Açık hesaplar ve iptal edilen ürünler dahil değildir.</p>
 <p class="muted"><strong>${quantity.format(units)} adet</strong> · ${quantity.format(rows.length)} farklı ürün</p>
 <div class="data-table"><table><thead><tr><th scope="col">Ürün</th><th scope="col">Satılan Adet</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${e(row.name)}</td><td><strong>${quantity.format(row.qty)}</strong></td></tr>`).join('')||'<tr><td colspan="2" class="empty-state">Bu tarihte ürün satışı yok.</td></tr>'}</tbody></table></div></section>`;
}

const staffReportTime=new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Istanbul'});
type DetailedReport=ReturnType<typeof detailedStaffReport>;
function staffSalesReport(rows:DetailedReport['sales']){
 const units=rows.reduce((sum,r)=>sum+r.quantity,0), amount=rows.reduce((sum,r)=>sum+r.amount,0);
 return `<section class="surface" id="staff-sales"><h2>Garson Bazında Satışlar</h2><p class="muted">Seçilen gün kapanan hesaplar, siparişi giren personele yazılır. Ayrıntıları görmek için personelin adına tıkla.</p>
 <p><strong>${money(amount)}</strong> toplam satış · ${units} adet</p>
 ${rows.map(r=>`<details class="surface"><summary><span class="staff-photo-name">${staffAvatar(r.id,true,r.name)}${staffNameLine(r.name,knownStaffRole(r.id),true)}</span> · ${r.bills} hesap · ${r.quantity} adet · <strong>${money(r.amount)}</strong></summary><div class="data-table">
 <table><thead><tr><th scope="col">Kapanış</th><th scope="col">Satış yeri</th><th scope="col">Ürün</th><th scope="col">Adet</th><th scope="col">Birim fiyat</th><th scope="col">Tutar</th></tr></thead>
 <tbody>${r.rows.map(x=>`<tr><td>${staffReportTime.format(new Date(x.at))}</td><td>${salePlace(x.table)}</td><td>${e(x.name)}</td><td>${x.qty}</td><td>${money(x.price)}</td><td><strong>${money(x.total)}</strong></td></tr>`).join('')}</tbody></table></div></details>`).join('')||'<p class="muted">Bu tarihte kapanmış satış yok.</p>'}</section>`;
}
function cashierReport(rows:DetailedReport['cashiers'],payments:DetailedReport['payments']){
 return `<section class="surface" id="cashier-collections"><h2>Kasiyer Bazında Tahsilatlar</h2><p class="muted">Ödemeyi kaydeden kişi gösterilir. Kısmi ödemeler ayrı satırlardır.</p>
 <div class="data-table"><table><thead><tr><th scope="col">Tahsilatı alan</th><th scope="col">İşlem</th><th scope="col">Nakit</th><th scope="col">Kart</th><th scope="col">Toplam</th></tr></thead>
 <tbody>${rows.map(r=>`<tr><td><span class="staff-photo-name">${staffAvatar(r.id,true,r.name)}${staffNameLine(r.name,knownStaffRole(r.id),true)}</span></td><td>${r.count}</td><td>${money(r.cash)}</td><td>${money(r.card)}</td><td><strong>${money(r.total)}</strong></td></tr>`).join('')||'<tr><td colspan="5" class="empty-state">Bu tarihte tahsilat yok.</td></tr>'}</tbody></table></div>
 <h3>Tahsilat Hareketleri</h3><div class="data-table"><table><thead><tr><th scope="col">Saat</th><th scope="col">Satış yeri</th><th scope="col">Tahsilatı alan</th><th scope="col">Ödeme türü</th><th scope="col">Tutar</th></tr></thead>
 <tbody>${payments.map(p=>`<tr><td>${staffReportTime.format(new Date(p.at))}</td><td>${salePlace(p.table)}</td><td><span class="staff-photo-name">${staffAvatar(p.actor.id,true,p.actor.name)}${staffNameLine(p.actor.name,knownStaffRole(p.actor.id),true)}</span></td><td>${p.method==='cash'?'Nakit':'Kart'}</td><td><strong>${money(p.amount)}</strong></td></tr>`).join('')||'<tr><td colspan="5" class="empty-state">Bu tarihte ödeme yok.</td></tr>'}</tbody></table></div></section>`;
}
const staffPhotoDialog=document.createElement('dialog');
staffPhotoDialog.className='staff-photo-dialog';
staffPhotoDialog.setAttribute('aria-labelledby','staff-photo-title');
document.body.append(staffPhotoDialog);
staffPhotoDialog.addEventListener('close',()=>{if(!staffPhotoDialog.open)staffPhotoDialog.replaceChildren();});
staffPhotoDialog.addEventListener('click',ev=>{if(ev.target===staffPhotoDialog)staffPhotoDialog.close();});
function openStaffPhoto(trigger:HTMLElement){
 const photo=trigger.querySelector('img')?.getAttribute('src')||'';
 if(staffPhotoDialog.open||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo))return;
 const name=trigger.dataset.staffPhotoName||'Personel fotoğrafı';
 staffPhotoDialog.innerHTML=`<div class="staff-photo-dialog-header"><h2 id="staff-photo-title">${e(name)}</h2>${btn('','close-staff-photo','icon-button','close','autofocus aria-label="Fotoğrafı kapat"')}</div><img src="${e(photo)}" alt="${e(name)}"/>`;
 staffPhotoDialog.showModal();
}
const avatarCache=new Map<string,string>();
const avatarInFlight=new Set<string>();
let avatarOwner='';
function staffAvatar(id:string|undefined,small=false, name?:string){
 if(!business||!id||!/^[a-f0-9-]{36}$/i.test(id))return `<span class="avatar${small?' staff-avatar-small':''}" aria-hidden="true">${icon('user')}</span>`;
 return `<span class="avatar${small?' staff-avatar-small':''}" aria-hidden="true" data-staff-avatar="${e(id)}" data-staff-photo-name="${e(name||view?.members.find(m=>m.id===id)?.name||(view?.staff.id===id?view.staff.name:view?.staffNames?.[id])||'Personel')}">${icon('user')}</span>`;
}
async function paintStaffAvatars(){
 if(!business||!view){if(avatarOwner){avatarCache.clear();avatarInFlight.clear();avatarOwner='';}return;}
 const owner=view.staff.id;
 if(avatarOwner!==owner){avatarOwner=owner;avatarCache.clear();avatarInFlight.clear();}
 const repaint=()=>{
  if(avatarOwner!==owner)return;
  document.querySelectorAll<HTMLElement>('[data-staff-avatar]').forEach(node=>{
   const id=node.dataset.staffAvatar||'';
   const p=avatarCache.get(id);
   if(!p||node instanceof HTMLButtonElement)return;
   const button=document.createElement('button');button.type='button';button.className=node.className+' staff-photo-trigger';
   button.dataset.staffAvatar=id;button.dataset.staffPhotoName=node.dataset.staffPhotoName;button.dataset.action='open-staff-photo';
   button.setAttribute('aria-label',`${button.dataset.staffPhotoName}: Fotoğrafı büyüt`);
   const img=document.createElement('img');img.src=p;img.alt='';img.loading='lazy';button.append(img);node.replaceWith(button);
  });
 };
 repaint();
 const pending=[...new Set([...document.querySelectorAll<HTMLElement>('[data-staff-avatar]')].map(el=>el.dataset.staffAvatar||'').filter(Boolean))].filter(id=>!avatarCache.has(id)&&!avatarInFlight.has(id));
 if(!pending.length)return;
 pending.forEach(id=>avatarInFlight.add(id));
 for(let offset=0;offset<pending.length;offset+=12){
  if(avatarOwner!==owner)return;
  const ids=pending.slice(offset,offset+12);
  try{
   const photos=await business.readStaffAvatars(ids);
   if(avatarOwner===owner){
    ids.forEach(id=>{const p=photos[id];avatarCache.set(id,typeof p==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(p)?p:'');});
    repaint();
   }
  }catch{/* Photo errors never interrupt ordering or payment. */}
  finally{if(avatarOwner===owner)ids.forEach(id=>avatarInFlight.delete(id));}
 }
}
function reports(){
 const today=businessDate(new Date()),date=salesDate||today;
 const state=view!,directory={...Object.fromEntries(state.members.map(m=>[m.id,m.name])),...state.staffNames,[state.staff.id]:state.staff.name};
 const {sales,payments,cashiers}=detailedStaffReport(state.bills,date,directory);
 const cash=cashiers.reduce((sum,r)=>sum+r.cash,0),card=cashiers.reduce((sum,r)=>sum+r.card,0);
 const closed=state.bills.filter(b=>b.closedAt&&businessDate(b.closedAt)===date).sort((a,b)=>Date.parse(b.closedAt!)-Date.parse(a.closedAt!));
 return `${heading('Satış ve Tahsilat Raporları','Satışı siparişi alan, tahsilatı ödemeyi alan personelden izle. Türkiye saati.')}
 <section class="surface"><form id="product-sales-form" class="inline-form"><label class="field">Satış tarihi<input type="date" name="date" value="${e(date)}" max="${today}" required/></label><button class="button secondary" type="submit">Göster</button></form></section>
 <div class="stats reports-stats">${[['Toplam Tahsilat',cash+card,'receipt'],['Nakit',cash,'cash'],['Kart',card,'card'],['Şu An Açık Hesap',state.bills.filter(b=>!b.closedAt).reduce((sum,b)=>sum+remainingBalance(b),0),'tables']].map(([label,value,ico],i)=>`<div class="stat"><div><span>${label}</span><strong>${money(value as number)}</strong><small>${i===3?'Anlık durum':date}</small></div><span class="stat-icon green">${icon(ico as string)}</span></div>`).join('')}</div>
 ${staffSalesReport(sales)}${cashierReport(cashiers,payments)}${productSalesReport(today)}
 <section class="surface"><h2>Kapanan Hesaplar</h2><p class="muted">Seçilen tarihte kapanan hesapların satış tutarı.</p>
 <div class="data-table"><table><thead><tr><th scope="col">Satış yeri</th><th scope="col">Kapanış</th><th scope="col">Satış tutarı</th></tr></thead><tbody>${closed.map(b=>`<tr><td>${b.channel==='pickup'?'Gel-Al':salePlace(b.table)}</td><td>${staffReportTime.format(new Date(b.closedAt!))}</td><td>${money(total(b))}</td></tr>`).join('')||'<tr><td colspan="3" class="empty-state">Bu tarihte kapanan hesap yok.</td></tr>'}</tbody></table></div></section>`;
}

function companyFields(info?:Partial<CompanyInfo>,editing=false){return `<label class="field">Şirket adı<input name="companyName" value="${e(info?.name||'')}" required maxlength="100"/></label>
<label class="field">Adres<textarea name="address" required maxlength="400">${e(info?.address||'')}</textarea></label>
<div class="setup-layout"><label class="field">Telefon (isteğe bağlı)<input name="phone" type="tel" value="${e(info?.phone||'')}" maxlength="40"/></label>
<label class="field">Şirket e-postası (isteğe bağlı)<input name="companyEmail" type="email" value="${e(info?.email||'')}" maxlength="160"/></label>
<label class="field">Vergi dairesi (isteğe bağlı)<input name="taxOffice" value="${e(info?.taxOffice||'')}" maxlength="100"/></label>
<label class="field">Vergi numarası (isteğe bağlı)<input name="taxNumber" value="${e(info?.taxNumber||'')}" maxlength="32"/></label></div>
${editing?`<div class="company-logo-preview" data-company-logo-display ${companyLogoSource()?'':'hidden'}>${companyLogoImage(companyLogoSource())}</div>`:''}
<label class="field">Şirket amblemi (isteğe bağlı)<input type="file" name="companyLogo" accept="image/*" aria-describedby="company-logo-help"/></label><p id="company-logo-help" class="muted footnote">JPEG veya PNG yükleyin. Amblem ana sayfanın üstünde görünür.</p>
${editing&&(companyLogoKey()||companyLogoSource())?'<label class="checkbox"><input type="checkbox" name="removeLogo"/> Mevcut amblemi kaldır</label>':''}`;}
function setupRow(role:'cashier'|'waiter'){return `<label class="field">${roleNames[role]} ad soyad<input name="${role}" maxlength="80" autocomplete="off" placeholder="İsteğe bağlı"/></label>`;}
function readCompany(str:(name:string)=>string):CompanyInfo{return {name:str('companyName').trim(),address:str('address').trim(),phone:str('phone').trim(),email:str('companyEmail').trim(),taxOffice:str('taxOffice').trim(),taxNumber:str('taxNumber').trim()};}
function businessEntry(){
 if(cashierTerminal)return `<section class="surface" style="max-width:660px;margin:0 auto"><h1>Kasiyer Ekranı</h1><p>Vardiyana başlamak için adını seç. İlk kullanımda yönetici koduyla bu kasaya bağlan.</p>${cashierSelectList()}${cashierJoinForm()}</section>`;
 if(directStaffCode&&!isInstalled())return `<section class="surface" style="max-width:780px;margin:0 auto"><h1>Troçki Kafe’yi Telefonuna Kur</h1><p>Kişisel QR doğrulandı. Kurulumdan sonra uygulamayı ana ekrandan aç ve <strong>Mevcut işletmeye bağlan → QR Kodunu Okut</strong>’ta bu aynı QR’ı göster. Yeni bir kod istemene gerek yok.</p>${installButton('button primary')}${businessInstallSteps()}</section>`;
 return `<section class="surface" style="max-width:780px;margin:0 auto"><h1>Troçki Kafe · İşletme Denemesi</h1>
${new URLSearchParams(location.search).get('kur')==='1'?'<section class="surface"><h2>Telefonuna kur</h2>'+businessInstallSteps()+'</section>':''}
<p>Yeni işletmeyi önce ana kasada kurun. Garson ve kasiyer telefonları aynı işletmeye cihaz koduyla katılır.</p>
<p class="form-error" role="alert">${e(loginError)}</p>
<details><summary><strong>1. Yeni işletme kur</strong></summary>
<form id="business-create-form" style="margin-top:1rem">
${companyFields()}
<label class="field">Yönetici ad soyad<input name="managerName" required maxlength="80" autocomplete="name"/></label>
<div id="setup-cashier">${setupRow('cashier')}</div>
${btn('+ Kasiyer Ekle','setup-add:cashier','button secondary')}
<div id="setup-waiter">${setupRow('waiter')}</div>
${btn('+ Garson Ekle','setup-add:waiter','button secondary')}
<label class="field" style="margin-top:1rem">Tek kullanımlık kurulum kodu<input name="license" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="64"/></label>
<button class="button primary wide" type="submit" ${busy?'disabled':''}>Şirketi Kaydet ve Başla</button></form></details>
<details style="margin-top:1rem" ${directStaffCode?'open':''}><summary><strong>2. Mevcut işletmeye bağlan</strong></summary>
<form id="business-join-form" style="margin-top:1rem"><label class="field">Yöneticinin verdiği cihaz kodu<input name="code" type="password" value="${e(directStaffCode||'')}" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="64"/></label>
<button class="button primary wide" type="submit" ${busy?'disabled':''}>Bu Cihazı Bağla</button></form>${btn('QR Kodunu Okut','scan-device-qr','button secondary wide')}</details>
</section>`;}

function companySettings(){if(business){const info=(view as View&{companyInfo?:CompanyInfo}).companyInfo;return `<section class="surface"><h2>Şirket Bilgileri</h2><form id="business-details-form">${companyFields(info,true)}<button class="button primary" type="submit">Şirket Bilgilerini Kaydet</button></form></section>`;}return `<section class="surface"><h2>Şirket Bilgileri</h2><p class="muted">${client.isDemo?'Şirket adı yalnızca bu deneme cihazında saklanır.':'Şirket adı aynı ortak sisteme bağlı tüm cihazlarda görünür.'} Boş bırakırsanız varsayılan ad gösterilir.</p><form id="company-form" class="inline-form"><label>Şirket Adı<input name="companyName" type="text" maxlength="100" value="${e(view!.companyName||'')}" placeholder="Örn. Çınar Kahve Ltd. Şti."/></label><button class="button primary" type="submit" ${busy?'disabled':''}>Şirket Adını Kaydet</button></form></section>`;}
async function campaignSettings(){
 if(!business||view?.staff.role!=='manager')return;
 const staff=view.staff.id;const campaign=await business.memberCampaign();
 if(view?.staff.id!==staff||page!=='settings')return;
 const options=view.products.filter(p=>p.active).map(p=>`<option value="${e(p.id)}" ${campaign.productId===p.id?'selected':''}>${e(p.name)}</option>`).join('');
 const rewards=view.products.filter(p=>p.active).map(p=>`<option value="${e(p.id)}" ${campaign.rewardProductId===p.id?'selected':''}>${e(p.name)}</option>`).join('');
 showModal(`<h2>Üye Puan Kampanyası</h2><p>Bu ürünün ödenen her adedi 1 puan. Hedefe ulaşan üye sonraki QR siparişinde ödülünü seçer. Kuralı değiştirirsen yeni dönem başlar.</p><form id="member-campaign-form"><label class="field">Puan kazandıran ürün<select name="product">${options}</select></label><label class="field">İndirim için gereken puan<input name="threshold" type="number" min="1" max="100" value="${campaign.threshold}" required></label><label class="field">Ödül türü<select name="mode"><option value="off" ${campaign.percent===0?'selected':''}>Kapalı</option><option value="percent" ${campaign.percent>0&&campaign.percent<100?'selected':''}>Yüzde indirimi</option><option value="free" ${campaign.percent===100?'selected':''}>1 ücretsiz ürün</option></select></label><label class="field">Yüzde indirimi seçilirse: oran (%)<input name="percent" type="number" min="1" max="99" value="${campaign.percent>0&&campaign.percent<100?campaign.percent:5}" required></label><label class="field">Ücretsiz ürün seçilirse: hediye<select name="reward">${rewards}</select></label><button class="button primary wide" type="submit">Kampanyayı Kaydet</button></form>`);
}
function settings(){return `${heading('Ayarlar','Troçki-Cafe’yi çalışma şeklinize göre düzenleyin.')}${installationCard()}${view!.staff.role==='manager'?companySettings()+(business?`<section class="surface"><h2>Gel-Al Siparişleri</h2><p class="muted">Müşteriler kafenizi uygulamada bulur ve siparişlerini adlarıyla teslim alır.</p>${btn('Gel-Al Ayarları','pickup-settings','button secondary')}</section><section class="surface"><h2>Üye Kampanyası</h2>${btn('Puan ve İndirim Ayarları','member-campaign','button secondary')}</section>`:''):''}<section class="surface"><h2>Görünüm</h2><p class="muted">Tema tercihi yalnızca bu cihazda saklanır.</p><div class="theme-options">${[['warm','Sıcak & Samimi','Kahve ve bakır tonları'],['light','Sade & Ferah','Açık zemin ve yeşil vurgular'],['dark','Modern & Koyu','Koyu zemin ve sıcak sarı']].map(([k,l,sub])=>`<button class="theme-card ${theme===k?'active':''}" data-action="theme:${k}" aria-label="${l}"><span class="theme-preview ${k}"><i></i><i></i><i></i><i></i></span><strong>${l} ${theme===k?icon('check',16):''}</strong><small>${sub}</small></button>`).join('')}</div></section>${view!.staff.role==='manager'?`<section class="surface"><h2>Masa Düzeni</h2><p class="muted">Dolu masalar kaldırılamaz. En fazla 100 masa ekleyebilirsiniz.</p><form id="tables-form" class="inline-form"><label>Masa sayısı<input name="count" type="number" min="1" max="100" value="${view!.tableCount}" required/></label><button class="button primary" type="submit">Kaydet</button></form></section>${!client.isDemo?members():''}`:''}${business?'':`<section class="surface"><h2>Ortak Sistem</h2><p class="muted">${client.isDemo?'Bu cihaz şu anda deneme modunda. Gerçek siparişler için ortak sisteme bağlanın.':`Bağlı proje: ${e(readConnection()?.url)}`}</p><div class="button-row">${btn('Bağlantıyı Düzenle','connection','button secondary','settings')}${btn('Kurulum Adımları','nav:setup','button secondary','book')}</div></section>`}${client.isDemo?`<section class="surface"><h2>Deneme Alanı</h2><p class="muted">Yetkilere göre ekranları deneyin. Bu seçim gerçek sistemde yetki vermez.</p><label class="field">Deneme rolü<select id="demo-role">${Object.entries(roleNames).map(([r,l])=>`<option value="${r}" ${client.demoRole===r?'selected':''}>${l}</option>`).join('')}</select></label>${btn('Örnek Verileri Yenile','reset-demo','button secondary','refresh')}</section>`:''}`;}
function members(){if(business)return `<section class="surface"><div class="section-top"><h2>Personel</h2>${btn('Personel Ekle','new-member','button primary','plus')}</div><p class="muted">Ad soyad ve pozisyonla ekleyin. Adres, telefon, e-posta ve fotoğraf isteğe bağlıdır ve yalnızca yöneticilere görünür.</p><div class="member-list">${view!.members.map(m=>`<div class="member">${staffAvatar(m.id)}<div>${staffNameLine(m.name,m.role)}<small>${m.active===false?'Pasif':'Aktif'}</small></div><div class="button-row">${btn('Personel Kartı',`member:${m.id}`,'button secondary','edit')}${m.active===false?'':btn('Cihaz Kodu',`business-invite:${m.id}`,'button secondary')}</div></div>`).join('')}</div></section>`;return `<section class="surface"><div class="section-top"><h2>Personel ve Garson Yönetimi</h2>${btn('Personel Ekle','new-member','button primary','plus')}</div><p class="muted">Önce Supabase Authentication → Users bölümünde kullanıcı oluşturun. Buradan Garson, Kasiyer veya Yönetici yetkisi verin. Pasife alınan personelin geçmiş satış kayıtları korunur.</p><div class="member-list">${view!.members.map(m=>`<div class="member"><span class="avatar">${icon('user')}</span><div>${staffNameLine(m.name,m.role)}<small>${m.active===false?'Pasif':'Aktif'}</small></div>${btn(m.active===false?'Etkinleştir':'Düzenle',`member:${m.id}`,'button secondary','edit')}</div>`).join('')}</div></section>`;}
function setup(){return `${heading('Ortak sistemi kurun','Bir kez kurun; kasa ve garsonlar aynı masalarda çalışsın.')}${installationCard()}<div class="setup-layout"><section class="surface setup-steps"><div class="setup-step"><span>1</span><div><h2>Supabase projesini oluşturun</h2><p><a href="https://supabase.com/dashboard" target="_blank" rel="noopener">Supabase panelinde</a> yeni bir proje açın. Proje ücretlerini ve kullanım sınırlarını kendi planınıza göre kontrol edin.</p></div></div><div class="setup-step"><span>2</span><div><h2>Veritabanını hazırlayın</h2><p>Aşağıdaki SQL dosyasını indirin. Supabase’de <strong>SQL Editor → New query</strong> açıp içeriğini yapıştırın ve <strong>Run</strong> ile bir kez çalıştırın.</p><a class="button secondary" href="${import.meta.env.BASE_URL}setup.sql" download="trocki-cafe-setup.sql">${icon('products')} Veritabanı Dosyasını İndir</a><p class="muted">Mevcut veritabanında tekrar çalıştırmayın. Bu dosya yeni proje içindir.</p></div></div><div class="setup-step"><span>3</span><div><h2>İlk yöneticiyi tanımlayın</h2><p><strong>Authentication → Users → Add user</strong> ile e-posta/şifreli, doğrulanmış kullanıcı oluşturun. Kullanıcının UUID değerini kopyalayın. SQL Editor’de aşağıdaki sorguyu UUID’yi değiştirerek çalıştırın:</p><pre><code>insert into private.staff (id, name, role)
values ('KULLANICI_UUID', 'Yönetici', 'manager');</code></pre><p>Garson ve kasiyerleri de Authentication bölümünde oluşturun; ardından uygulamadaki <strong>Ayarlar → Personel Ekle</strong> bölümünden yetkilendirin. Genel kullanıcı kaydını Authentication ayarlarından kapatabilirsiniz.</p></div></div><div class="setup-step"><span>4</span><div><h2>Her cihazı aynı projeye bağlayın</h2><p>Projenin <strong>Connect / API Keys</strong> bölümündeki proje adresini ve <strong>publishable key</strong> değerini alın. Her cihazda aşağıdaki bağlantı alanına aynı değerleri girin, ardından kendi personel hesabıyla giriş yapın.</p><p><strong>Secret veya service_role anahtarını kullanmayın.</strong> Veriler giriş yapan ve yetkilendirilen personelle paylaşılır.</p>${btn('Proje Bilgilerini Gir','connection','button primary','plus')}</div></div><div class="setup-step"><span>5</span><div><h2>İki cihazla kontrol edin</h2><p>Garson hesabıyla bir masaya çay ekleyin. Kasa ekranında yaklaşık 3 saniye içinde görünmesini kontrol edin. Kasadan ödeme alıp masanın iki cihazda da boşaldığını doğrulayın.</p></div></div></section><aside class="surface setup-note"><span class="setup-note-icon">${icon('coffee',35)}</span><h2>Tek bağlantı.<br/>Tüm ekip.</h2><p>GitHub Pages uygulamayı yayınlar. Supabase personel girişlerini ve ortak kayıtları tutar.</p><ul><li>Telefon ve tablet uyumlu</li><li>Personel bazlı yetkilendirme</li><li>Nakit ve kart ödeme kaydı</li><li>Ortak masa ve siparişler</li></ul><p class="muted">Kart seçimi, POS cihazında alınan ödemenin kaydıdır. Uygulama karttan para çekmez.</p></aside></div>`;}
function login(){if(deviceToken)return `<div class="login-wrap"><section class="login-card"><span class="login-icon">${icon('coffee',42)}</span><h1>Güvenli cihaz girişi</h1><p>Tek kullanımlık yönetici bağlantısı. Bu cihazda oturumu açın.</p><p role="alert" class="form-error">${e(loginError)}</p>${btn(busy?'Giriş yapılıyor…':'Troçki Cafe’ye Gir','device-login','button primary wide','',busy?'disabled':'')}</section></div>`;return `<div class="login-wrap"><section class="login-card"><span class="login-icon">${icon('coffee',42)}</span><h1>Hoş geldiniz.</h1>${readConnection()?.url==='https://stpusxgkmfdgczjmzxgw.supabase.co'?`<form id="device-code-form"><p>İlk kurulumda tek kullanımlık cihaz kodunu girin. Sonraki açılışlarda bu cihazdaki oturum kullanılır.</p><label class="field">Cihaz kodu<input name="code" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="72" required placeholder="Kodu buraya yapıştırın"/></label><button class="button primary wide" type="submit" ${busy?'disabled':''}>${busy?'Lütfen bekleyin…':'Bu Cihazı Bağla'}</button></form>`:''}<p>Kayıtlı e-posta adresinizi girin. E-postanıza gelen giriş bağlantısını bu cihazda açın. Şifre gerekmez, oturumunuz açık kalır.</p><form id="login-form"><label class="field">E-posta<input type="email" name="email" autocomplete="email" inputmode="email" required placeholder="isim@kafe.com" value="${e(loginEmail)}"/></label><p class="form-error" role="alert">${e(loginError)}</p><p role="status" aria-live="polite">${e(loginMessage)}</p><button class="button primary wide" type="submit" ${busy?'disabled':''}>${busy?'Lütfen bekleyin…':'Giriş Bağlantısı Gönder'}</button></form><div class="login-links">${btn('Bağlantı Ayarları','connection','text-button')}${btn('Kurulum Rehberi','nav:setup','text-button')}</div></section></div>`;}
function offlineBanner(){
 if(!view||!business||!canPay())return '';
 const rows=business.offlineSales();
 if(online&&!rows.length&&!offlineError)return '';
 return `<div class="pending-banner" role="status">${!online?'İnternet bağlantısı yok. Yalnız tezgâhta nakit satış kaydedilebilir. ':''}${rows.length?`${rows.length} nakit satış bu cihazda, henüz kasaya aktarılmadı. ${money(rows.reduce((sum,r)=>sum+r.action.expectedTotal,0))}`:''}
 ${offlineError?`<strong>${e(offlineError)}</strong> Kayıtlar silinmedi. Yöneticiyle kontrol edin; yeniden tahsil etmeyin. `:''}
 ${rows.length&&online?btn('Kayıtları Aktar','offline-sync','button secondary','refresh',syncingOffline||!!client.pending?'disabled':''):''}</div>`;
}
async function syncOffline(){
 if(!view||!business||!online||syncingOffline||client.pending||!business.offlineSales().length)return;
 syncingOffline=true;const actor=view.staff.id;
 try{
  const next=await business.syncOffline();
  if(next&&view?.staff.id===actor){view=next;offlineError='';toast('Bekleyen nakit satışlar aktarıldı.');}
 }catch(err){if(view?.staff.id===actor)offlineError=errorMessage(err);}
 finally{syncingOffline=false;if(view?.staff.id===actor)render();}
}
function render(){app.innerHTML=`${sidebar()}<div class="main-shell">${header()}${view?`<div class="mobile-staff-heading">${staffNameLine(view.staff.name,view.staff.role)}</div>`:''}${demoBanner()}${offlineBanner()}${view&&client.pending?`<div class="pending-banner">Bir işlemin sonucu bekleniyor. Yeni işlemden önce aynı kaydı tekrar deneyin. ${btn('Tekrar Dene','retry','button secondary','refresh',busy?'disabled':'')}</div>`:''}${page==='tables'&&isMolaCafe()?companyEmblem(true):''}<main>${view?(page==='tables'?tablesPage():page==='counter'&&canCounter()?counterPage():page==='products'?heading('Ürünler','Menünün en güzel hali.')+`<section class="surface">${business&&view.staff.role==='manager'?btn('Standart Menüyü Ekle','seed-business-menu','button secondary','plus',busy?'disabled':''):''}${catalog(true)}</section>`:page==='reports'?reports():page==='settings'?settings():business?settings():setup()):business?businessEntry():page==='setup'?setup():login()}</main><footer class="main-footer"><span>Troçki-Cafe <span class="version">v1.0</span></span><span>${client.isDemo?'Keyifli bir servis için tasarlandı.':lastSync?`Son güncelleme ${lastSync}`:'Personel girişi bekleniyor'}</span></footer></div>`;void paintStaffAvatars();void paintCompanyLogo();paintGuestQueue();paintPickupQueue();}
function showModal(content:string){modal.innerHTML=`<div class="modal-header">${btn('','close-modal','icon-button','close','aria-label="Pencereyi kapat"')}</div>${content}`;modal.showModal();}
function productModal(p?:Product){showModal(`<h2>${p?'Ürünü Düzenle':'Yeni Ürün'}</h2><p class="muted">Fiyat değişikliği kayıtlı siparişleri etkilemez.</p><form id="product-form" data-id="${e(p?.id||crypto.randomUUID())}"><label class="field">Ürün adı<input name="name" value="${e(p?.name||'')}" maxlength="80" required/></label><label class="field">Kategori<select name="category">${categories.map(c=>`<option ${p?.category===c?'selected':''}>${c}</option>`).join('')}</select></label><label class="field">Fiyat (₺)<input name="price" value="${p?(p.price/100).toFixed(2):''}" inputmode="decimal" required/></label><label class="checkbox"><input type="checkbox" name="active" ${!p||p.active?'checked':''}/> Satışa açık</label><button class="button primary wide" type="submit">Ürünü Kaydet</button></form>${p?btn('Stok Düzenle','stock:'+e(p.id),'button secondary wide','products'):''}`);}
function stockModal(p:Product){
 if(view?.staff.role!=='manager')return;
 if(modal.open)modal.close();
 showModal(`<h2>Stok Düzenle</h2><p class="muted">${e(p.name)}</p><p><strong>${stockLabel(p)}</strong></p><p class="muted">Satışa hazır, eldeki gerçek adedi girin. Boş bırakırsanız stok takibi yapılmaz. Sipariş kaydedilince stok azalır; iptal edilince geri eklenir.</p><form id="stock-form" data-id="${e(p.id)}" data-expected="${p.stock??''}"><label class="field">Stoktaki adet<input type="number" name="stock" inputmode="numeric" min="0" max="${maxStock}" step="1" value="${p.stock??''}" placeholder="Örn. 20"/></label><button class="button primary wide" type="submit">Stoku Kaydet</button></form>`);
}
function paymentModal(){const b=billAt(selected);if(!b)return;showModal(`<span class="eyebrow">MASA ${String(selected).padStart(2,'0')}</span><h2>Ödeme Al</h2><p class="muted">Kalan hesap <strong>${money(remainingBalance(b))}</strong>. Parçalı ödeme için tutarı değiştirin.</p><form id="payment-form" data-bill="${b.id}"><label class="field">Ödeme tutarı<input type="text" name="amount" inputmode="decimal" value="${remainingBalance(b)/100}" required/></label><fieldset class="payment-methods"><legend>Ödeme türü</legend><label><input type="radio" name="method" value="cash" checked/>${icon('cash')} Nakit</label><label><input type="radio" name="method" value="card"/>${icon('card')} Kart</label></fieldset><p class="muted footnote">Bu işlem tahsilatı kaydeder. Karttan para çekmez.</p><button class="button primary wide" type="submit">${icon('check')} Ödemeyi Kaydet</button></form>`);}
function counterPaymentModal(){
 if(!canCounter()||client.pending||busy||!Object.keys(counterCart).length)return;
 const amount=draftTotalFor(counterCart);
 showModal(`<h2>Tezgâh Ödemesi</h2><p>Satış toplamı: <strong>${money(amount)}</strong></p><form id="counter-payment-form" data-total="${amount}"><fieldset class="payment-methods"><legend>Ödeme türü</legend><label><input type="radio" name="method" value="cash" checked/>${icon('cash')} Nakit</label><label><input type="radio" name="method" value="card" ${online?'':'disabled'}/>${icon('card')} Kart</label></fieldset><p class="muted footnote">${online?'Alınan ödemeyi kaydeder. Uygulama karttan para çekmez.':'Yalnız alınmış nakit kaydedilir. Satış, bağlantı gelene kadar bu cihazda bekler.'}</p><button class="button primary wide" type="submit">${online?'Satışı Tamamla':'Nakit Satışı Bu Cihaza Kaydet'}</button></form>`);
}
function connectionModal(){const c=readConnection();showModal(`<h2>Ortak Sistem Bağlantısı</h2><p class="muted">Tüm cihazlarda aynı proje bilgilerini kullanın. Her personel kendi hesabıyla giriş yapar.</p><form id="connection-form"><label class="field">Supabase proje adresi<input name="url" type="url" required placeholder="https://proje.supabase.co" value="${e(c?.url||'')}"/></label><label class="field">Publishable / anon anahtarı<textarea name="key" rows="3" required placeholder="sb_publishable_…">${e(c?.key||'')}</textarea></label><p class="muted footnote">Secret / service_role anahtarı girmeyin. Bu bilgiler bu tarayıcıda saklanır.</p><button class="button primary wide" type="submit">Kaydet ve Girişe Geç</button></form>${c?btn('Bu cihazı deneme moduna al','disconnect','button secondary wide'):''}`);}
async function memberModal(id?:string){const m=view!.members.find(m=>m.id===id);if(business){const epoch=++staffCardEpoch;const profile=m?await business.readStaffProfile(m.id):null;if(epoch!==staffCardEpoch||page!=='settings'||view?.staff.role!=='manager')return;showModal(`<h2>${m?'Personeli Düzenle':'Personel Ekle'}</h2><form id="business-member-form" data-id="${e(m?.id||'')}"><label class="field">Ad soyad<input name="name" value="${e(m?.name||'')}" maxlength="80" required/></label><label class="field">Pozisyon<select name="role">${(['waiter','cashier','manager'] as const).map(r=>`<option value="${r}" ${m?.role===r?'selected':''}>${roleNames[r]}</option>`).join('')}</select></label><label class="field">Adres (isteğe bağlı)<textarea name="address" maxlength="400">${e(profile?.address||'')}</textarea></label><label class="field">Telefon (isteğe bağlı)<input name="phone" type="tel" maxlength="40" value="${e(profile?.phone||'')}"/></label><label class="field">E-posta (isteğe bağlı)<input name="email" type="email" maxlength="160" value="${e(profile?.email||'')}"/></label>
${profile?.photo?.startsWith('data:image/jpeg;base64,')?`<button type="button" class="staff-photo-trigger staff-card-photo" data-action="open-staff-photo" data-staff-photo-name="${e(m?.name||'Personel')}" aria-label="${e(m?.name||'Personel')}: Fotoğrafı büyüt"><img data-staff-photo alt="" src="${e(profile.photo)}"/></button><label class="checkbox"><input name="removePhoto" type="checkbox"/> Fotoğrafı kaldır</label>`:''}
<label class="field">Fotoğraf (isteğe bağlı)<input name="photo" type="file" accept="image/*"/></label><p class="muted">Adres, telefon ve e-postayı yalnız yöneticiler görür. Fotoğraf, personel adıyla birlikte telefon ve raporlarda görünebilir.</p>
${m?`<label class="checkbox"><input name="remove" type="checkbox" ${m.active===false?'checked':''}/> Pasife al</label>`:''}<button class="button primary wide" type="submit">Personeli Kaydet</button></form>${m&&m.id!==view!.staff.id?btn('Personeli Sil',`business-delete-staff:${m.id}`,'button secondary wide'):''}`);return;}showModal(`<h2>${m?'Personeli Düzenle':'Personel Ekle'}</h2><p class="muted">Kullanıcı önce Supabase Authentication bölümünde oluşturulmalıdır.</p><form id="member-form"><label class="field">Kullanıcı UUID<input name="id" value="${e(m?.id||'')}" ${m?'readonly':''} required/></label><label class="field">Ad soyad<input name="name" value="${e(m?.name||'')}" maxlength="80" required/></label><label class="field">Yetki<select name="role">${Object.entries(roleNames).map(([r,l])=>`<option value="${r}" ${m?.role===r?'selected':''}>${l}</option>`).join('')}</select></label><button type="submit" class="button primary wide">Yetkiyi Kaydet</button>${m?`<label class="checkbox"><input type="checkbox" name="remove"/> Personeli pasife al (geçmiş satışları koru)</label>`:''}</form>`);}
async function mutate(action:Action){if(busy||syncingOffline)return false;if(business&&!online){toast('Bu işlem için internet gerekiyor.',true);return false;}busy=true;render();modal.querySelectorAll<HTMLButtonElement>('button[type=submit]').forEach(b=>b.disabled=true);try{view=await client.send(action);if(action.type==='set_member')avatarCache.delete(action.member.id);online=true;if(action.type==='add_order')cart={};if(action.type==='counter_sale')counterCart={};if(modal.open)modal.close();toast(action.type==='add_order'?'Sipariş kaydedildi.':action.type==='counter_sale'?'Tezgâh satışı kaydedildi.':action.type==='pay'?(billAt(selected)?'Ödeme kaydedildi.':'Hesap kapatıldı.'):'Değişiklik kaydedildi.');return true;}catch(err){toast(errorMessage(err),true);return false;}finally{busy=false;render();modal.querySelectorAll<HTMLButtonElement>('button[type=submit]').forEach(b=>b.disabled=false);}}
function errorMessage(err:unknown){return err instanceof Error?err.message:'İşlem yapılamadı. Bağlantınızı kontrol edin.';}
let refreshing=false;
async function refresh(initial=false){
 if(refreshing||syncingOffline)return;refreshing=true;
 try{
  const wasOnline=online,next=await client.load();online=true;
  lastSync=new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
  const changed=JSON.stringify(next)!==JSON.stringify(view);view=next;
  if(selected>(view?.tableCount||12))selected=1;
  if(business&&view&&canPay()&&!document.hidden&&Date.now()-lastPresence>7000){
   lastPresence=Date.now();void business.reportCashierAvailable().catch(()=>{});
  }
  void refreshGuestQueue();void refreshPickupQueue();
  if(initial||!wasOnline||changed&&!(document.activeElement instanceof HTMLInputElement||document.activeElement instanceof HTMLTextAreaElement||document.activeElement instanceof HTMLSelectElement))render();
  if(!wasOnline||initial||!offlineError)void syncOffline();
 }catch(err){
  const mustRender=online||initial;online=false;
  if(initial)loginError=errorMessage(err);if(mustRender)render();
 }finally{refreshing=false;}
}
let qrScanEpoch=0,qrScanFrame=0,qrStream:MediaStream|null=null;
function stopDeviceScan(){qrScanEpoch++;cancelAnimationFrame(qrScanFrame);qrStream?.getTracks().forEach(t=>t.stop());qrStream=null;}
modal.addEventListener('close',stopDeviceScan);
window.addEventListener('pagehide',stopDeviceScan);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&modal.querySelector('#device-scan-preview')){stopDeviceScan();modal.close();}});
async function scanDeviceQr(){
 if(!navigator.mediaDevices?.getUserMedia){toast('Kamera kullanılamıyor. Cihaz kodunu elle yapıştırabilirsin.',true);return;}
 stopDeviceScan();const epoch=qrScanEpoch;
 showModal('<h2>QR Kodunu Okut</h2><p>Telefonu bilgisayarda gösterilen cihaz QR koduna tut.</p><video id="device-scan-preview" autoplay muted playsinline style="width:100%;max-height:55vh;background:#101614;border-radius:12px"></video><p id="device-scan-status" role="status">Kamera açılıyor…</p>');
 const video=modal.querySelector<HTMLVideoElement>('#device-scan-preview')!;const status=modal.querySelector<HTMLElement>('#device-scan-status')!;
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:720},height:{ideal:720}}});
  if(epoch!==qrScanEpoch||!modal.open){stream.getTracks().forEach(t=>t.stop());return;}
  qrStream=stream;video.srcObject=stream;await video.play();
  const {default:decode}=await import('jsqr');
  if(epoch!==qrScanEpoch||!modal.open)return;
  status.textContent='QR kodu çerçevenin ortasına getir.';
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error('Kamera görüntüsü işlenemedi.');
  let last=0;
  const scan=(now:number)=>{
   if(epoch!==qrScanEpoch||!modal.open)return;
   if(now-last>=200&&video.readyState>=2&&video.videoWidth>0&&video.videoHeight>0){
    last=now;const scale=Math.min(1,480/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    const decoded=decode(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'});
    if(decoded){
     const code=readDeviceQr(decoded.data);
     if(code){
      const input=document.querySelector<HTMLInputElement>('#business-join-form [name="code"]');
      stopDeviceScan();modal.close();
      if(input){input.value=code;toast('QR okundu. Bu Cihazı Bağla’ya bas.');}
      return;
     }
     status.textContent='Bu, Troçki Kafe cihaz QR kodu değil.';
    }
   }
   qrScanFrame=requestAnimationFrame(scan);
  };
  qrScanFrame=requestAnimationFrame(scan);
 }catch(err){if(epoch!==qrScanEpoch||!modal.open)return;stopDeviceScan();status.textContent=(err instanceof DOMException&&err.name==='NotAllowedError')?'Kamera izni verilmedi. İzin verip yeniden dene veya kodu elle yapıştır.':'Kamera açılmadı. QR yerine cihaz kodunu elle yapıştırabilirsin.';}
}

async function handle(action:string){const [kind,...parts]=action.split(':');const id=parts.join(':');
 if(kind==='device-login'){if(busy||!deviceToken)return;busy=true;loginError='';render();try{await client.redeemDeviceLogin(deviceToken);deviceToken='';await refresh(true);}catch(err){loginError=errorMessage(err);deviceToken='';}finally{busy=false;render();}}
 else if(kind==='member-campaign')await campaignSettings();
 else if(kind==='guest-queue'&&guestQueueReady()){
  if(modal.open)return;
  showModal('<h2>QR Siparişler</h2><p class="muted">Onayladığın sipariş masanın adisyonuna eklenir.</p><div data-guest-queue-content></div>');
  paintGuestQueue();void refreshGuestQueue();
 }
 else if(kind==='guest-table-qr')await guestTableQr(Number(id));
 else if(kind==='guest-rotate'&&confirm('Bu masanın eski QR kodu geçersiz olacak. Yeni kod oluşturulsun mu?'))await guestTableQr(Number(id),true);
 else if(kind==='guest-copy'){const field=modal.querySelector<HTMLInputElement>('#guest-table-url');if(field){try{await navigator.clipboard.writeText(field.value);toast('Bağlantı kopyalandı.');}catch{field.focus();field.select();}}}
 else if(kind==='guest-print')window.print();
 else if(kind==='guest-accept'||kind==='guest-reject')await decideGuestOrder(id,kind==='guest-accept');
 else if(kind==='cashier-switch'&&cashierTerminal&&view){
  if(!verifyShiftReady()||modal.open)return;
  showModal(`<h2>Kasiyer Değiştir</h2><p>Vardiyaya başlayacak kasiyeri seçin.</p>${cashierSelectList()}${cashierJoinForm()}`);
  void paintStaffAvatars();
 }
 else if(kind==='switch-cashier'&&business&&cashierTerminal){
  if(!verifyShiftReady())return;
  busy=true;
  try{view=await business.switchCashier(id);page='tables';search='';category='Tümü';online=true;if(modal.open)modal.close();toast(view.staff.name+' kasada aktif.');}
  catch(err){if(modal.open)modal.close();toast(errorMessage(err),true);}
  finally{busy=false;render();}
 }
 else if(kind==='nav'){if(id==='counter'&&!canCounter())return;if(Object.keys(cart).length&&id!=='tables'){toast('Yeni siparişiniz masa ekranında bekliyor.');}page=id;search='';category='Tümü';render();window.scrollTo(0,0);}
 else if(kind==='table'){if(selected!==Number(id)&&Object.keys(cart).length){toast('Önce yeni siparişi kaydedin veya ürün adetlerini sıfırlayın.',true);return;}selected=Number(id);render();if(innerWidth<900)document.querySelector('#order-panel')?.scrollIntoView({behavior:'smooth',block:'start'});}
 else if(kind==='filter'){filter=id;render();}
 else if(kind==='category'){category=id;render();}
 else if(kind==='add'){const p=view!.products.find(p=>p.id===id&&p.active);if(!p)return;const draft=activeCart(),existing=draft[id]?.qty||0;if(p.stock!=null&&existing>=p.stock){toast('Yetersiz stok.',true);return;}const c=draft[id]||(draft[id]={qty:0,note:''});if(c.qty>=99)return;c.qty++;render();}
 else if(kind==='draft-minus'){const draft=activeCart();if(draft[id]&&!--draft[id].qty)delete draft[id];render();}
 else if(kind==='item-plus'||kind==='item-minus'){const b=billAt(selected),i=b?.items.find(i=>i.id===id);if(b&&i)await mutate({type:'change_item',billId:b.id,itemId:i.id,delta:kind==='item-plus'?1:-1});}
 else if(kind==='save-order'){await mutate({type:'add_order',table:selected,items:Object.entries(cart).map(([productId,c])=>({productId,...c}))});}
 else if(kind==='counter-pay')counterPaymentModal();
 else if(kind==='pay')paymentModal();
 else if(kind==='new-product')productModal();
 else if(kind==='edit')productModal(view!.products.find(p=>p.id===id));
 else if(kind==='stock'){const p=view!.products.find(p=>p.id===id);if(p)stockModal(p);}
 else if(kind==='theme'){theme=id;localStorage.setItem('trocki-cafe-theme',theme);document.documentElement.dataset.theme=theme;render();}
 else if(kind==='show-order')document.querySelector('.order-footer')?.scrollIntoView({behavior:'smooth',block:'center'});
 else if(kind==='show-menu')document.querySelector('#menu-section')?.scrollIntoView({behavior:'smooth'});
 else if(kind==='close-modal')modal.close();
 else if(kind==='business-install-qr'&&business)businessInstallQr();
 else if(kind==='pickup-queue'&&guestQueueReady()){showModal('<h2>Gel-Al Siparişleri</h2><p class="muted">Siparişler doğrudan bu ekrana gelir. Hazır olduğunda müşteriyi adıyla çağırın veya garsonla gönderin. Tahsilatı teslim sırasında kaydedin.</p><div data-pickup-content></div>');paintPickupQueue();void refreshPickupQueue();}
 else if(kind==='pickup-settings')await pickupSettings();
 else if(kind==='pickup-on'&&confirm('Kafe adınız müşteri uygulamasında aranabilir olacak ve kasaya gel-al siparişleri gelebilecek. Açmak istiyor musunuz?'))await pickupSettings(true);
 else if(kind==='pickup-off'&&confirm('Yeni gel-al siparişleri kapansın mı? Mevcut siparişler kasada kalır.'))await pickupSettings(false);
 else if(kind==='pickup-copy'){const input=modal.querySelector<HTMLInputElement>('#pickup-share-link');if(input){try{await navigator.clipboard.writeText(input.value);toast('Müşteri bağlantısı kopyalandı.');}catch{input.focus();input.select();}}}
 else if(kind==='pickup-step'&&['prepare','ready','cash','card','gift','cancel'].includes(parts[1]))await stepPickup(parts[0],parts[1] as PickupStep);
 else if(kind==='install-help')installationHelp();
 else if(kind==='install-app'){const result=await requestInstallation();if(result==='instructions')installationHelp();else if(result==='accepted')toast('Kurulumu tarayıcınızdan tamamlayın.');else if(result==='installed')toast('Uygulama zaten uygulama modunda açık.');}
 else if(kind==='connection')connectionModal();
 else if(kind==='disconnect'){saveConnection(null);location.reload();}
 else if(kind==='refresh'){await refresh(true);toast(online?'Ekran güncellendi.':'Bağlantı kurulamadı.',!online);}
 else if(kind==='logout'){try{await client.logout();view=null;cart={};counterCart={};page='tables';render();}catch(err){toast(errorMessage(err),true);}}
 else if(kind==='reset-demo'){if(confirm('Bu cihazdaki deneme kayıtları örnek verilerle yenilensin mi?')){client.resetDemo();cart={};await refresh(true);}}
 else if(kind==='setup-add'&&business&&(id==='cashier'||id==='waiter')){const box=document.querySelector('#setup-'+id);if(box&&box.children.length<25)box.insertAdjacentHTML('beforeend',setupRow(id));}
 else if(kind==='seed-business-menu'&&business&&view?.staff.role==='manager'){
  if(busy||!confirm('Eksik standart ürünler eklenecek. Mevcut ürün, fiyat ve stoklar değişmeyecek. Devam edilsin mi?'))return;
  busy=true;render();
  try{const before=view.products.length;view=await business.seedMenu();const diff=view.products.length-before;toast(diff>0?diff+' standart ürün eklendi.':'Standart ürünlerin hepsi zaten var.');}
  catch(err){toast(errorMessage(err),true);}finally{busy=false;render();}
 }
 else if(kind==='scan-device-qr'&&business){await scanDeviceQr();}
 else if(kind==='business-invite'&&business){const person=view?.members.find(m=>m.id===id);if(!person)return;const code=await business.invite(id);const image=await makeDeviceQr(code).catch(()=>null);showModal(`<h2>${e(person.name)} · Cihaz Kodu</h2><p>Uygulama yüklü değilse telefonun normal kamerasıyla okut ve kurulumu tamamla. Sonra Kafe İşletme’yi aç, <strong>Mevcut işletmeye bağlan → QR Kodunu Okut</strong> bölümünden aynı QR’ı okut. Kod tek kullanımlık ve 30 dakika geçerli; yalnız ilgili kişiye göster.</p>${image?`<img alt="Bu cihazı bağlamak için QR kodu" src="${image}" style="display:block;margin:1rem auto;width:min(100%,294px);height:auto"/>`:''}<details><summary>Kodu elle kopyala</summary><label class="field">Cihaz kodu<textarea id="business-invite-code" rows="3" readonly>${e(code)}</textarea></label>${btn('Kodu Kopyala','copy-business-invite','button primary wide')}</details>`);}
 else if(kind==='copy-business-invite'&&business){const input=modal.querySelector<HTMLTextAreaElement>('#business-invite-code');if(input){try{await navigator.clipboard.writeText(input.value);toast('Kod kopyalandı.');}catch{input.focus();input.select();}}}
 else if(kind==='business-delete-staff'&&business&&view?.staff.role==='manager'){
  const person=view.members.find(m=>m.id===id);
  if(busy||!person||person.id===view.staff.id||!confirm(`${person.name} silinsin mi? Cihaz erişimi kapanır ve iletişim bilgileri ile fotoğraf silinir. Geçmiş satış ve tahsilat kayıtları korunur.`))return;
  busy=true;
  modal.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=true);
  try{view=await business.deleteStaff(id);avatarCache.delete(id);if(modal.open)modal.close();toast('Personel silindi.');}
  catch(err){toast(errorMessage(err),true);}
  finally{busy=false;render();modal.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.disabled=false);}
 }
 else if(kind==='new-member')await memberModal();else if(kind==='member')await memberModal(id);
 else if(kind==='offline-sync')await syncOffline();
 else if(kind==='retry'){if(busy||!view)return;busy=true;try{const kind=client.pending?.action.type;view=await client.retry();if(kind==='add_order')cart={};if(kind==='counter_sale'){counterCart={};if(modal.open)modal.close();}toast('Bekleyen işlem doğrulandı.');}catch(err){toast(errorMessage(err),true);}finally{busy=false;render();}}
}
document.addEventListener('click',ev=>{const target=(ev.target as HTMLElement).closest<HTMLElement>('[data-action]');if(target&&!target.hasAttribute('disabled')){ev.preventDefault();if(target.dataset.action==='open-staff-photo'){openStaffPhoto(target);return;}if(target.dataset.action==='close-staff-photo'){staffPhotoDialog.close();return;}void handle(target.dataset.action!).catch(err=>toast(errorMessage(err),true));}});
document.addEventListener('input',ev=>{const input=ev.target as HTMLInputElement;if(input.id==='product-search'){search=input.value;const pos=input.selectionStart;render();const next=document.querySelector<HTMLInputElement>('#product-search');next?.focus();if(next&&pos!==null&&next.type!=='search')next.setSelectionRange(pos,pos);}const draft=activeCart();if(input.dataset.note&&draft[input.dataset.note])draft[input.dataset.note].note=input.value;});
document.addEventListener('change',ev=>{const input=ev.target as HTMLSelectElement;if(input.id==='demo-role'){client.demoRole=input.value as Role;cart={};void refresh(true);}});
document.addEventListener('submit',ev=>{ev.preventDefault();void submit(ev.target as HTMLFormElement).catch(err=>toast(errorMessage(err),true));});
async function submit(form:HTMLFormElement){const data=new FormData(form);const str=(key:string)=>String(data.get(key)||'');
 if(form.id==='member-campaign-form'&&business&&view?.staff.role==='manager'){
  if(busy||!online)return;busy=true;const button=form.querySelector<HTMLButtonElement>('button[type=submit]');if(button)button.disabled=true;
  try{await business.memberCampaign({percent:str('mode')==='free'?100:str('mode')==='percent'?Number(str('percent')):0,productId:str('product'),threshold:Number(str('threshold')),rewardProductId:str('mode')==='free'?str('reward'):null});modal.close();toast('Kampanya ayarı kaydedildi.');}
  finally{busy=false;if(button)button.disabled=false;}return;
 }
 if(form.id==='cashier-terminal-join' &&business&&cashierTerminal){
  if(!verifyShiftReady())return;
  const submit=form.querySelector<HTMLButtonElement>('button[type=submit]'),status=form.querySelector<HTMLElement>('[role=alert]');
  if(submit)submit.disabled=true;busy=true;
  try{await business.join(str('code').trim().toLowerCase());await refresh(true);page='tables';if(modal.open)modal.close();render();}
  catch(err){if(status)status.textContent=errorMessage(err);else toast(errorMessage(err),true);}
  finally{busy=false;if(submit)submit.disabled=false;}
  return;
 }
 if(form.id==='counter-payment-form'){
  if(!canCounter()||busy||client.pending||!Object.keys(counterCart).length)return;
  const method=str('method');if(method!=='cash'&&method!=='card')return;
  const expectedTotal=Number(form.dataset.total);
  if(draftTotalFor(counterCart)!==expectedTotal){modal.close();toast('Tutar değişti. Sepeti yeniden kontrol edin.',true);return;}
  const action={type:'counter_sale',items:Object.entries(counterCart).map(([productId,item])=>({productId,...item})),method,expectedTotal} as const;
  if(business&&!online){
   if(method!=='cash')return toast('Bağlantı yokken kart işlemi kaydedilemez.',true);
   const already=business.offlineSales();
   for(const entry of action.items){
    const product=view?.products.find(p=>p.id===entry.productId&&p.active);
    if(!product)throw Error('Ürün satışa açık değil.');
    const reserved=already.flatMap(r=>r.action.items).reduce((sum,r)=>sum+(r.productId===entry.productId?r.qty:0),0);
    if(product.stock!=null&&product.stock<reserved+entry.qty)throw Error('Son görülen stok bu satışa yetmiyor.');
   }
   business.recordOffline(action);counterCart={};if(modal.open)modal.close();render();
   toast('Nakit satış bu cihaza kaydedildi. Bağlantı gelince aktarılacak.');return;
  }
  if(business?.offlineSales().length){toast('Önce bekleyen nakit kayıtlarını aktarın.',true);return;}
  const ok=await mutate(action);
  if(!ok&&client.pending&&modal.open)modal.close();
  return;
 }
 if(business&&(form.id==='business-create-form'||form.id==='business-join-form')){
  if(busy)return;
  const submitButton=form.querySelector<HTMLButtonElement>('button[type=submit]');
  const original=submitButton?.textContent;
  if(submitButton){submitButton.disabled=true;submitButton.textContent='Bağlanıyor…';}
  busy=true;loginError='';
  const status=document.querySelector<HTMLElement>('.form-error');if(status)status.textContent='';
  try{
   if(form.id==='business-create-form'){
    const people:SetupStaff[]=[];
    for(const role of ['cashier','waiter'] as const)for(const value of data.getAll(role)){
     const name=String(value).trim();if(name)people.push({name,role});
    }
    const logo=data.get('companyLogo');
    await business.create(str('license').trim(),readCompany(str),str('managerName').trim(),people,logo instanceof File&&logo.size?await staffPhotoJpeg(logo):undefined);
   }else await business.join(str('code').trim());
   page='tables';await refresh(true);
  }catch(err){loginError=errorMessage(err);if(status)status.textContent=loginError;}
  finally{busy=false;if(submitButton){submitButton.disabled=false;submitButton.textContent=original||'Devam Et';}}
  return;
 }
 if(business&&form.id==='business-details-form'){
  if(busy||view?.staff.role!=='manager')return;
  const submitButton=form.querySelector<HTMLButtonElement>('button[type=submit]');
  if(submitButton?.disabled)return;
  if(submitButton)submitButton.disabled=true;
  try{
   const file=data.get('companyLogo');
   const logo=file instanceof File&&file.size?await staffPhotoJpeg(file):data.has('removeLogo')?'':undefined;
   if(!form.isConnected)return;
   await mutate({type:'set_company_details',info:readCompany(str),...(logo===undefined?{}:{logo})});
  }finally{if(submitButton&&form.isConnected)submitButton.disabled=false;}
  return;
 }
 if(business&&form.id==='business-member-form'){
  const name=str('name').trim();const role=str('role') as Role;
  if(name.length<2||!['manager','cashier','waiter'].includes(role))throw Error('Ad soyad ve pozisyonu girin.');
  if(busy)return;
  const button=form.querySelector<HTMLButtonElement>('button[type="submit"]');if(button?.disabled)return;if(button)button.disabled=true;
  try{
   const upload=data.get('photo');
   let photo=data.has('removePhoto')?'':form.querySelector<HTMLImageElement>('[data-staff-photo]')?.getAttribute('src')||'';
   if(upload instanceof File&&upload.size)photo=await staffPhotoJpeg(upload);
   if(!form.isConnected||!modal.open)return;
   await mutate({type:'set_member',member:{id:form.dataset.id||crypto.randomUUID(),name,role},remove:data.has('remove'),profile:{address:str('address').trim(),phone:str('phone').trim(),email:str('email').trim(),photo}});
  }finally{if(button&&form.isConnected)button.disabled=false;}
  return;
 }
 if(form.id==='device-code-form'){
  if(busy)return;
  const code=str('code').trim();
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(code)){
   loginError='Cihaz kodu eksik veya hatalı. Sohbetteki kodu bütünüyle kopyalayın.';render();return;
  }
  busy=true;loginError='';loginMessage='';render();
  try{await client.redeemDeviceLogin(code);await refresh(true);}
  catch(err){loginError=errorMessage(err);}
  finally{busy=false;render();}
  return;
 }
 if(form.id==='login-form'){if(busy)return;busy=true;loginEmail=str('email').trim();loginError='';loginMessage='';render();try{await client.sendLoginLink(loginEmail);loginMessage='E-posta adresinize giriş bağlantısı gönderildi. Bu cihazda bağlantıyı açın. Gelen kutusunda yoksa istenmeyen postaları kontrol edin.';}catch(err){loginError=errorMessage(err);}finally{busy=false;render();}}
 else if(form.id==='product-sales-form'){const date=str('date');if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&date<=businessDate(new Date())){salesDate=date;render();document.querySelector<HTMLButtonElement>('#product-sales-form button')?.focus();}}
 else if(form.id==='payment-form')await mutate({type:'pay',billId:form.dataset.bill!,amount:parseMoney(str('amount')),method:str('method') as 'cash'|'card'});
 else if(form.id==='product-form')await mutate({type:'save_product',product:{id:form.dataset.id!,name:str('name').trim(),category:str('category'),price:parseMoney(str('price')),active:data.has('active'),icon:view!.products.find(p=>p.id===form.dataset.id)?.icon||categoryIcon(str('category'))}});
 else if(form.id==='stock-form'){const value=str('stock').trim(),expected=form.dataset.expected; if(value&&!/^\d+$/.test(value))throw Error('Stok tam sayı olmalıdır.');await mutate({type:'set_stock',productId:form.dataset.id!,quantity:value===''?null:Number(value),expected:expected===''?null:Number(expected)});}
 else if(form.id==='company-form')await mutate({type:'set_company_name',name:str('companyName')});
 else if(form.id==='tables-form')await mutate({type:'set_tables',count:Number(str('count'))});
 else if(form.id==='connection-form'){saveConnection({url:str('url').trim(),key:str('key').trim()});location.reload();}
 else if(form.id==='member-form'){if(!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(str('id')))throw Error('Geçerli bir kullanıcı UUID’si girin.');await mutate({type:'set_member',member:{id:str('id'),name:str('name').trim(),role:str('role') as Role},remove:data.has('remove')});}
}
client.supabase?.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'&&session&&!view)setTimeout(()=>void refresh(true),0);});
registerInstallation();render();void refresh(true);setInterval(()=>{if(!busy&&!document.hidden&&!client.isDemo)void refresh();},3000);

window.addEventListener('offline',()=>{if(business&&online){online=false;render();}});
window.addEventListener('online',()=>{if(business&&!busy)void refresh();});
document.addEventListener('visibilitychange',()=>{if(business&&!busy&&!document.hidden)void refresh();});

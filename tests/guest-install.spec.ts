import {test,expect} from '@playwright/test';
const host='http://127.0.0.1:3011/trocki-cafe/isletme/';
const clean=host+'musteri/', key='b'.repeat(64);
const item={id:'cay',name:'Demleme Çay',price:4000,category:'Çaylar',icon:'tea',available:true};
test('older table QR opens installable menu; locally registered user can order without SMS',async({page,context})=>{
 await page.setViewportSize({width:390,height:844});
 const outbound:any[]=[];
 await page.route('**/rest/v1/rpc/**',r=>{
  const n=r.request().url().split('/').pop();outbound.push(r.request().postDataJSON());
  if(n==='cafe2_guest_menu')return r.fulfill({json:{name:'Deneme Kafe',table:2,products:[item]}});
  if(n==='cafe2_guest_submit_member')return r.fulfill({json:'waiting'});
  if(n==='cafe2_guest_status')return r.fulfill({json:'accepted'});
  return r.abort();
 });
 await page.goto(host+'?musteri=1#masa='+key);
 await expect(page).toHaveURL(clean+'#masa='+key);
 await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href','./isletme/musteri/manifest.webmanifest');
 const manifest=await (await context.request.get(clean+'manifest.webmanifest')).json();
 expect(manifest.start_url).toBe('./');
 const icon = new URL(manifest.icons[0].src,clean).href;
 expect((await context.request.get(icon)).ok()).toBe(true);
 await page.getByRole('button',{name:'Müşteri Profili',exact:true}).click();
 await expect(page.locator('#guest-profile-form input')).toHaveCount(3);
 await page.getByLabel('Ad',{exact:true}).fill('Ada');
 await page.getByLabel('Soyad',{exact:true}).fill('Deniz');
 await page.getByLabel('Telefon numarası').fill('05321112233');
 await page.getByRole('button',{name:'Profili Oluştur'}).click();
 await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
 await page.getByRole('button',{name:'Siparişi Gönder',exact:true}).click();
 await page.getByRole('button',{name:'Durumu Yenile',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Siparişiniz alındı'})).toBeVisible();
 await page.getByRole('button',{name:'Profilim'}).click();
 await expect(page.getByText('Deneme Kafe · Masa 2')).toBeVisible();
 expect(outbound.filter(o=>o.p_phone)).toEqual([expect.objectContaining({p_first:'Ada',p_last:'Deniz',p_phone:'05321112233'})]);
 await page.getByRole('button',{name:'Kapat',exact:true}).click();
 await page.goto(clean);
 await expect(page.getByRole('button',{name:'QR Kodunu Okut'})).toBeVisible();
 await page.getByRole('button',{name:'Profilim'}).click();
 await expect(page.getByText('Deneme Kafe · Masa 2')).toBeVisible();
 await page.getByRole('button',{name:'Profili ve Yerel Geçmişi Sil'}).click();
 await page.getByRole('button',{name:'Sil',exact:true}).click();
 await expect(page.getByRole('button',{name:'Müşteri Profili',exact:true})).toBeVisible();
});
test('clean customer welcome page has a phone install guide and camera fallback',async({page})=>{
 await page.goto(clean+'?kur=1');
 await expect(page.getByText('Paylaş → Ana Ekrana Ekle → Ekle')).toBeVisible();
 await page.getByRole('button',{name:'Kapat',exact:true}).click();
 await page.getByRole('button',{name:'QR Kodunu Okut'}).click();
 await expect(page.getByRole('status').getByText(/Kamera açılamadı/)).toBeVisible();
});
test('all three profile values only join a QR order when customer chooses the member action',async({page})=>{
 let memberPayload:Record<string,unknown>|null=null;
 await page.route('**/rest/v1/rpc/cafe2_guest_menu',r=>r.fulfill({json:{name:'Deneme Kafe',table:2,products:[item]}}));
 await page.route('**/rest/v1/rpc/cafe2_guest_submit_member',r=>{memberPayload=r.request().postDataJSON();return r.fulfill({json:'waiting'});});
 await page.goto(clean+'#masa='+key);
 await page.getByRole('button',{name:'Müşteri Profili',exact:true}).click();
 await page.getByLabel('Ad',{exact:true}).fill('Ada');
 await page.getByLabel('Soyad',{exact:true}).fill('Deniz');
 await page.getByLabel('Telefon numarası').fill('05321112233');
 await page.getByRole('button',{name:'Profili Oluştur'}).click();
 await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
 expect(memberPayload).toBeNull();
 await page.getByRole('button',{name:'Siparişi Gönder',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Sipariş kasaya ulaştı'})).toBeVisible();
 expect(memberPayload).toMatchObject({p_first:'Ada',p_last:'Deniz',p_phone:'05321112233',p_total:4000});
});
test('earned discount shows net price before checkout and sends a single claim with receipt proof',async({page})=>{
 const proof='11111111-1111-4111-8111-111111111111';
 await page.addInitScript(({proof})=>localStorage.setItem('trocki-cafe-guest-profile-v1',JSON.stringify({
  id:'customer-example',details:{first:'Ada',last:'Deniz',phone:'05321112233'},
  history:[{member:true,status:'accepted',id:proof,date:100,total:20000,place:'Deneme Kafe',table:2}]
 })),{proof});
 await page.route('**/rest/v1/rpc/cafe2_guest_menu',r=>r.fulfill({json:{name:'Deneme Kafe',table:2,products:[item],memberPercent:5,memberThreshold:5,memberProduct:'Demleme Çay'}}));
 await page.route('**/rest/v1/rpc/cafe2_guest_campaign_status',r=>{
  expect(r.request().postDataJSON()).toEqual({p_key:key,p_proofs:[proof]});
  return r.fulfill({json:{percent:5,points:5,threshold:5,rewards:1,proof}});
 });
 let sent=0;
 await page.route('**/rest/v1/rpc/cafe2_guest_submit_discounted',r=>{
  sent++;expect(r.request().postDataJSON()).toMatchObject({p_total:4000,p_percent:5,p_discounted_total:3800,p_proof:proof});
  return r.fulfill({json:'waiting'});
 });
 await page.goto(clean+'#masa='+key);
 await expect(page.getByText('5/5 puan · 1 indirim hakkı')).toBeVisible();
 await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
 await expect(page.locator('.guest-campaign')).toContainText('38,00');
 await page.getByRole('button',{name:'İndirimi Kullan ve Siparişi Gönder'}).click();
 await expect(page.getByRole('heading',{name:'Sipariş kasaya ulaştı'})).toBeVisible();
 expect(sent).toBe(1);
});
test('eligible member can select a free drink and see zero as the quoted total',async({page})=>{
 const proof='11111111-1111-4111-8111-111111111111';
 await page.addInitScript(({proof})=>localStorage.setItem('trocki-cafe-guest-profile-v1',JSON.stringify({
  id:'customer-example',details:{first:'Ada',last:'Deniz',phone:'05321112233'},
  history:[{member:true,status:'accepted',id:proof,date:100,total:20000,place:'Deneme Kafe',table:2}]
 })),{proof});
 await page.route('**/rest/v1/rpc/cafe2_guest_menu',r=>r.fulfill({json:{name:'Deneme Kafe',table:2,products:[item],memberPercent:100,memberThreshold:5,memberProduct:'Demleme Çay',rewardProductId:'cay'}}));
 await page.route('**/rest/v1/rpc/cafe2_guest_campaign_status',r=>r.fulfill({json:{percent:100,points:5,threshold:5,rewards:1,proof,rewardProductId:'cay'}}));
 await page.route('**/rest/v1/rpc/cafe2_guest_submit_discounted',r=>{
  expect(r.request().postDataJSON()).toMatchObject({p_total:4000,p_percent:100,p_discounted_total:0,p_proof:proof});
  return r.fulfill({json:'waiting'});
 });
 await page.route('**/rest/v1/rpc/cafe2_guest_status',r=>r.fulfill({json:'accepted'}));
 await page.goto(clean+'#masa='+key);
 await expect(page.getByText('Demleme Çay · 5 puana 1 Demleme Çay hediye')).toBeVisible();
 await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
 await expect(page.locator('.guest-campaign')).toContainText('0,00');
 await page.getByRole('button',{name:'Hediyeyi Kullan ve Siparişi Gönder'}).click();
 await expect(page.getByRole('heading',{name:'Sipariş kasaya ulaştı'})).toBeVisible();
 await page.getByRole('button',{name:'Durumu Yenile'}).click();
 await expect(page.getByRole('heading',{name:'Hediyen onaylandı'})).toBeVisible();
 await expect(page.getByText('Bu QR siparişi için ücret alınmaz.')).toBeVisible();
});

test('reopening the installed start page remembers the last cafe menu but never its table',async({page})=>{
 const other='c'.repeat(64);
 let menuCalls=0;
 await page.route('**/rest/v1/rpc/**',r=>{
  expect(r.request().url()).toContain('/cafe2_guest_menu');
  menuCalls++;
  const {p_key}=r.request().postDataJSON();
  return r.fulfill({json:{name:p_key===other?'Başka Kafe':'Mola Cafe',table:p_key===other?8:2,products:[item]}});
 });
 await page.goto(clean+'#masa='+key);
 await expect(page.getByRole('heading',{name:'Mola Cafe'})).toBeVisible();
 await page.goto(clean);
 await expect(page.getByRole('heading',{name:'Mola Cafe'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Demleme Çay'})).toBeVisible();
 await expect(page.getByRole('button',{name:'QR Kodunu Okut'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Sepete Ekle'})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Sepetim'})).toHaveCount(0);
 await expect(page.getByText(/Masa 2/)).toHaveCount(0);
 expect(menuCalls).toBe(1);
 await page.goto(clean+'#masa='+other);
 await expect(page.getByRole('heading',{name:'Başka Kafe'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Sepete Ekle'})).toBeVisible();
 await page.goto(clean);
 await expect(page.getByRole('heading',{name:'Başka Kafe'})).toBeVisible();
 expect(menuCalls).toBe(2);
});

test('the remembered menu refreshes with a read-only code and never keeps the table key',async({page})=>{
 const browseKey='d'.repeat(64);
 await page.route('**/rest/v1/rpc/cafe2_guest_menu',r=>r.fulfill({json:{name:'Mola Cafe',table:2,products:[item],browseKey}}));
 await page.route('**/rest/v1/rpc/cafe2_customer_browse',r=>{
  expect(r.request().postDataJSON()).toEqual({p_browse:browseKey});
  return r.fulfill({json:{name:'Mola Cafe',products:[{...item,price:4500}]}});
 });
 await page.goto(clean+'#masa='+key);
 await expect(page.getByRole('heading',{name:'Mola Cafe'})).toBeVisible();
 await page.goto(clean);
 await expect(page.locator('.guest-product')).toContainText('45,00');
 const data=await page.evaluate(()=>localStorage.getItem('trocki-cafe-remembered-menu-v1'));
 expect(data).toContain(browseKey);
 expect(data).not.toContain(key);
 expect(data).not.toContain('"table"');
 await expect(page.getByRole('button',{name:'Sepete Ekle'})).toHaveCount(0);
});

test('pickup order from a fresh phone needs no table and displays ready by reference',async({page})=>{
 const pickup='d'.repeat(64), mock='**/rest/v1/rpc/';
 let state='waiting';
 await page.route(mock+'cafe2_pickup_menu',r=>r.fulfill({json:{name:'Mola Cafe',products:[item],acceptingOrders:true}}));
 await page.route(mock+'cafe2_pickup_submit',r=>{
  const d=r.request().postDataJSON();
  expect(d).toMatchObject({p_key:pickup,p_first:'Ada',p_last:'Deniz',p_total:4000});
  expect(d).not.toHaveProperty('p_table');
  return r.fulfill({json:{status:state,code:'D413AB17',total:4000}});
 });
 await page.route(mock+'cafe2_pickup_status',r=>r.fulfill({json:{status:state,code:'D413AB17',total:4000}}));
 await page.goto(clean);
 await expect(page.getByRole('button',{name:'Kafe Bul',exact:true})).toHaveCount(0);
 await page.goto(clean+'?kafe='+pickup);
 await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href',new RegExp('/cafe-pickup-manifest\\?kafe='+pickup+'$'));
 await expect(page.getByText('Gel-al · Siparişin adına hazırlanır.')).toBeVisible();
 await expect(page.getByRole('link',{name:'Kafe Değiştir',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
 await page.getByRole('button',{name:'Üye Ol ve Devam Et',exact:true}).click();
 await page.getByLabel('Ad',{exact:true}).fill('Ada');
 await page.getByLabel('Soyad',{exact:true}).fill('Deniz');
 await page.getByLabel('Telefon numarası').fill('05321112233');
 await page.getByRole('button',{name:'Profili Oluştur'}).click();
 await expect(page.getByRole('radio',{name:'Telefondan kartla öde'})).toBeDisabled();
 await expect(page.getByRole('radio',{name:'Teslim alırken kasada öde'})).toBeChecked();
 await page.getByRole('button',{name:'Gel-Al Siparişini Gönder'}).click();
 await expect(page.getByText('D413AB17',{exact:true})).toBeVisible();
 state='ready';
 await page.getByRole('button',{name:'Durumu Yenile'}).click();
 await expect(page.getByRole('heading',{name:'Siparişin hazır'})).toBeVisible();
 await page.goto(clean);
 await expect(page.getByRole('heading',{name:'Siparişin hazır'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Mola Cafe'})).toBeVisible();
});

test('confirmed pickup automatically clears the basket, returns to the menu and tracks two independent orders',async({page})=>{
 const shop='e'.repeat(64);
 const submissions:string[]=[];
 const records=new Map<string,{status:string;code:string;total:number}>();
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-guest-profile-v1',JSON.stringify({
  id:'customer-test',details:{first:'Ada',last:'Deniz',phone:'05321112233'},history:[]
 })));
 await page.route('**/rest/v1/rpc/cafe2_pickup_menu',r=>r.fulfill({json:{name:'Deneme Kafe',products:[item],acceptingOrders:true}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_submit',r=>{
  const {p_id,p_total,p_items}=r.request().postDataJSON();
  expect(p_items).toEqual([{productId:'cay',qty:1}]);
  submissions.push(p_id);
  const receipt={status:'waiting',code:submissions.length===1?'BIRINCI':'IKINCI',total:p_total};
  records.set(p_id,receipt);
  return r.fulfill({json:receipt});
 });
 await page.route('**/rest/v1/rpc/cafe2_pickup_status',r=>r.fulfill({json:records.get(r.request().postDataJSON().p_id)??null}));
 await page.goto(clean+'#gelal='+shop);
 const send=async()=>{
  await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
  await page.getByRole('button',{name:'Gel-Al Siparişini Gönder',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Menü',exact:true})).toBeVisible();
  await expect(page.getByText('Henüz ürün seçmedin.')).toBeVisible();
 };
 await send();
 await expect(page.getByText('BIRINCI',{exact:true})).toBeVisible();
 await send();
 await expect(page.getByText('IKINCI',{exact:true})).toBeVisible();
 expect(submissions).toHaveLength(2);expect(submissions[0]).not.toBe(submissions[1]);
 records.get(submissions[0])!.status='ready';
 await page.getByRole('button',{name:'Durumu Yenile',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Siparişin hazır',exact:true})).toBeVisible();
 await expect(page.getByText('BIRINCI',{exact:true})).toBeVisible();
 await page.reload();
 for(const code of ['BIRINCI','IKINCI'])await expect(page.getByText(code,{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Sepete Ekle',exact:true})).toBeVisible();
});

test('a rejected pickup submission keeps the basket and never announces success',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-guest-profile-v1',JSON.stringify({id:'profile',details:{first:'Ada',last:'Deniz',phone:'05321112233'},history:[]})));
 await page.route('**/rest/v1/rpc/cafe2_pickup_menu',r=>r.fulfill({json:{name:'Deneme Kafe',products:[item],acceptingOrders:true}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_submit',r=>r.fulfill({status:400,json:{code:'22023',message:'Stok değişti.'}}));
 await page.goto(clean+'#gelal='+'d'.repeat(64));
 await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
 await page.getByRole('button',{name:'Gel-Al Siparişini Gönder',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Stok değişti.');
 await expect(page.locator('#guest-basket')).toContainText('1 × Demleme Çay');
 await expect(page.getByRole('heading',{name:'Sipariş kasaya ulaştı'})).toHaveCount(0);
});

test('an accepted pickup with a dropped response is recovered without sending it twice',async({page})=>{
 const code='TESTBAG';
 let orderId='',sent=0;
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-guest-profile-v1',JSON.stringify({id:'profile',details:{first:'Ada',last:'Deniz',phone:'05321112233'},history:[]})));
 await page.route('**/rest/v1/rpc/cafe2_pickup_menu',r=>r.fulfill({json:{name:'Deneme Kafe',products:[item],acceptingOrders:true}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_submit',r=>{
  orderId=r.request().postDataJSON().p_id;sent++;return r.abort('connectionreset');
 });
 await page.route('**/rest/v1/rpc/cafe2_pickup_status',r=>r.fulfill({json:r.request().postDataJSON().p_id===orderId?{status:'waiting',code,total:4000}:null}));
 await page.goto(clean+'#gelal='+'d'.repeat(64));
 await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
 await page.getByRole('button',{name:'Gel-Al Siparişini Gönder',exact:true}).click();
 await expect(page.getByText(code,{exact:true})).toBeVisible({timeout:9000});
 await expect(page.getByText('Henüz ürün seçmedin.')).toBeVisible();
 expect(sent).toBe(1);
});

test('ready push only opts in by button and associates the current pickup receipt',async({page})=>{
 const shop='d'.repeat(64), id='e8dcb323-b704-42a7-92b8-1e50c89c45e3';
 await page.addInitScript(({shop,id})=>{
  const state={permission:'default',sub:null as any, clicks:0};
  Object.defineProperty(window,'Notification',{value:{get permission(){return state.permission;},requestPermission:async()=>{state.clicks++;state.permission='granted';return state.permission;}}});
  Object.defineProperty(window,'PushManager',{value:function(){}});
  Object.defineProperty(navigator.serviceWorker,'ready',{get:()=>Promise.resolve({pushManager:{
   getSubscription:async()=>state.sub,subscribe:async()=>state.sub={toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'B'.repeat(87),auth:'A'.repeat(22)}}),unsubscribe:async()=>{state.sub=null;return true;}}
  }})});
  localStorage.setItem('trocki-cafe-guest-profile-v1',JSON.stringify({id:'profile',details:{first:'Ada',last:'Deniz',phone:'05321112233'},history:[]}));
  localStorage.setItem('trocki-cafe-pickup-orders-v1',JSON.stringify([{shop,id,profileId:'profile',receipt:{status:'waiting',total:4000,code:'DENE-QR'},date:Date.now(),items:[{productId:'cay',qty:1}],total:4000}]));
 },{shop,id});
 await page.route('**/rest/v1/rpc/cafe2_pickup_menu',r=>r.fulfill({json:{name:'Deneme Kafe',products:[item],acceptingOrders:true}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_status',r=>r.fulfill({json:{status:'waiting',total:4000,code:'DENE-QR'}}));
 const actions:string[]=[];
 await page.route('**/functions/v1/cafe-pickup-push',r=>{
  const body=r.request().postDataJSON();actions.push(body.action);
  if(body.action==='subscribe')expect(body).toMatchObject({shop,orderIds:[id]});
  if(body.action==='config')return r.fulfill({json:{publicKey:'B'.repeat(87)}});
  return r.fulfill({json:{ok:true}});
 });
 await page.goto(clean+'#gelal='+shop);
 await expect(page.getByText('DENE-QR',{exact:true})).toBeVisible();
 expect(actions).toEqual([]);
 await page.getByRole('button',{name:'Hazır Bildirimini Aç'}).click();
 await expect(page.getByText('Hazır bildirimi bu telefonda açık.')).toBeVisible();
 expect(actions).toEqual(['config','subscribe']);
 await page.getByRole('button',{name:'Bildirimleri Kapat'}).click();
 await expect(page.getByText('Hazır bildirimi kapatıldı.')).toBeVisible();
 await expect.poll(()=>actions).toEqual(['config','subscribe','unsubscribe']);
});

test('delivered pickups leave the live menu and remain accessible in the order archive',async({page})=>{
 const shop='f'.repeat(64), id='ffb5ea2d-ff58-4826-9cc5-1d5819ce9f3c';
 let delivered=false;
 await page.addInitScript(({shop,id})=>{
  localStorage.setItem('trocki-cafe-guest-profile-v1',JSON.stringify({id:'profile',details:{first:'Ada',last:'Deniz',phone:'05321112233'},history:[]}));
  localStorage.setItem('trocki-cafe-pickup-orders-v1',JSON.stringify([{id,shop,profileId:'profile',items:[{productId:'cay',qty:1}],total:4000,receipt:{status:'ready',code:'ARSIV123',total:4000},date:Date.now()}]));
 },{shop,id});
 await page.route('**/rest/v1/rpc/cafe2_pickup_menu',r=>r.fulfill({json:{name:'Deneme Kafe',products:[item],acceptingOrders:true}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_status',r=>r.fulfill({json:{status:delivered?'delivered':'ready',code:'ARSIV123',total:4000}}));
 await page.goto(clean+'#gelal='+shop);
 await expect(page.getByText('ARSIV123',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Sepete Ekle',exact:true}).click();
 delivered=true;
 await page.getByRole('button',{name:'Durumu Yenile',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Gel-Al Siparişlerim',exact:true})).toHaveCount(0);
 await expect(page.getByText('ARSIV123',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Menü',exact:true})).toBeVisible();
 await expect(page.locator('#guest-basket')).toContainText('1 × Demleme Çay');
 await page.getByRole('button',{name:/^Sipariş Arşivi/}).click();
 const archive=page.getByRole('dialog');
 await expect(archive.getByText('ARSIV123',{exact:true})).toBeVisible();
 await expect(archive.getByText('Teslim edildi',{exact:true})).toBeVisible();
});

test('an unlinked installed shortcut reconnects using the cafe link and opens its menu on later launch',async({page})=>{
 const code='e'.repeat(64);
 await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_menu',r=>{
  expect(r.request().postDataJSON()).toEqual({p_key:code});
  return r.fulfill({json:{name:'Mola Cafe',products:[item],acceptingOrders:true}});
 });
 await page.goto(clean);
 await expect(page.getByRole('button',{name:'Kurulum QR’ını Okut'})).toBeVisible();
 await page.getByRole('button',{name:'Bağlantıyı Gir'}).click();
 await page.getByLabel('Gel-Al bağlantısı').fill('https://other.test/isletme/musteri/?kafe='+code);
 await page.getByRole('button',{name:'Menüyü Aç',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('müşteri bağlantısını kullan');
 await page.getByLabel('Gel-Al bağlantısı').fill(clean+'?kur=1#gelal='+code);
 await page.getByRole('button',{name:'Menüyü Aç',exact:true}).click();
 await expect(page).toHaveURL(clean+'?kafe='+code);
 await expect(page.getByRole('heading',{name:'Mola Cafe',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Kurulum QR’ını Okut'})).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Sepetim',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Menüyü Aç',exact:true})).toBeVisible();
 await page.goto(clean);
 await expect(page.getByRole('heading',{name:'Mola Cafe',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Demleme Çay',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Kurulum QR’ını Okut'})).toHaveCount(0);
});

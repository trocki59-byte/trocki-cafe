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
 await page.route(mock+'cafe2_pickup_find',r=>r.fulfill({json:[{name:'Mola Cafe',key:pickup}]}));
 await page.route(mock+'cafe2_pickup_menu',r=>r.fulfill({json:{name:'Mola Cafe',products:[item],acceptingOrders:true}}));
 await page.route(mock+'cafe2_pickup_submit',r=>{
  const d=r.request().postDataJSON();
  expect(d).toMatchObject({p_key:pickup,p_first:'Ada',p_last:'Deniz',p_total:4000});
  expect(d).not.toHaveProperty('p_table');
  return r.fulfill({json:{status:state,code:'D413AB17',total:4000}});
 });
 await page.route(mock+'cafe2_pickup_status',r=>r.fulfill({json:{status:state,code:'D413AB17',total:4000}}));
 await page.goto(clean);
 await page.getByLabel('Kafe adı').fill('Mola');
 await page.getByRole('button',{name:'Kafe Bul'}).click();
 await page.getByRole('link',{name:'Mola Cafe',exact:true}).click();
 await expect(page.getByText('Gel-al · Siparişin adına hazırlanır.')).toBeVisible();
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

import {test,expect} from '@playwright/test';
const start='http://127.0.0.1:3011/trocki-cafe/isletme/';
const key='a'.repeat(64);
const product={id:'cay',name:'Demleme Çay',price:4000,category:'Çaylar',active:true,icon:'tea'};
const manager={id:'11111111-1111-4111-8111-111111111111',name:'Test Yönetici',role:'manager'};
test('on a phone the customer signs up after scanning one QR, sends an order and sees its acknowledgement',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','staff-token-must-not-be-used'));
 let staffRequests=0,submitted=0;
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>{staffRequests++;return r.abort();});
 await page.route('**/rest/v1/rpc/cafe2_guest_menu',r=>r.fulfill({json:{name:'Deneme Kafe',table:3,products:[{...product,available:true}]}}));
 await page.route('**/rest/v1/rpc/cafe2_guest_submit_member',r=>{
  const args=r.request().postDataJSON();submitted++;
  expect(args.p_key).toBe(key);expect(args.p_total).toBe(4000);
  expect(args).toMatchObject({p_first:'Ada',p_last:'Deniz',p_phone:'05321112233'});
  expect(args.p_items).toEqual([{productId:'cay',qty:1}]);
  return r.fulfill({json:'waiting'});
 });
 await page.route('**/rest/v1/rpc/cafe2_guest_status',r=>r.fulfill({json:'accepted'}));
 await page.goto(start+'?musteri=1#masa='+key);
 await expect(page.getByRole('heading',{name:'Deneme Kafe'})).toBeVisible();
 await expect(page.getByText(/Masa 3 · Menüden/)).toBeVisible();
 await page.getByRole('button',{name:'Sepete Ekle'}).click();
 await expect(page.getByRole('button',{name:'Siparişi Gönder',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Üye Ol ve Devam Et',exact:true}).click();
 await page.getByLabel('Ad',{exact:true}).fill('Ada');
 await page.getByLabel('Soyad',{exact:true}).fill('Deniz');
 await page.getByLabel('Telefon numarası').fill('05321112233');
 await page.getByRole('button',{name:'Profili Oluştur'}).click();
 await page.getByRole('button',{name:'Siparişi Gönder',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Sipariş kasaya ulaştı'})).toBeVisible();
 await page.getByRole('button',{name:'Durumu Yenile'}).click();
 await expect(page.getByRole('heading',{name:'Siparişiniz alındı'})).toBeVisible();
 expect(staffRequests).toBe(0);expect(submitted).toBe(1);
});

test('manager can open the selected table QR; cashier can approve its order',async({page})=>{
 const order={id:'11111111-1111-4111-8111-111111111112',table:3,total:4000,items:[{name:product.name,qty:1,note:''}],createdAt:new Date().toISOString()};
 let pending=true;
 Object.assign(order,{customerMatch:'registered'});
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-staff'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{companyName:'Deneme Kafe',staff:manager,bills:[],tableCount:12,products:[product],members:[manager],staffNames:{}}}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.route('**/rest/v1/rpc/cafe2_guest_queue',r=>r.fulfill({json:pending?[order]:[]}));
 await page.route('**/rest/v1/rpc/cafe2_guest_qr',r=>{
  expect(r.request().postDataJSON().p_table).toBe(3);
  return r.fulfill({json:key});
 });
 await page.route('**/rest/v1/rpc/cafe2_guest_decide',r=>{
  expect(r.request().postDataJSON().p_id).toBe(order.id);
  expect(r.request().postDataJSON().p_accept).toBe(true);
  pending=false;return r.fulfill({json:'accepted'});
 });
 await page.goto(start);
 await page.getByRole('button',{name:'Masa QR Menüsü'}).click();
 await expect(page.getByRole('img',{name:'Masa 3 sipariş QR kodu'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Menüyü Aç'})).toHaveAttribute('href',start+'musteri/#masa='+key);
 await page.getByRole('button',{name:'Pencereyi kapat'}).click();
 await expect(page.locator('[data-guest-pending]').getByText('Kayıtlı müşteri',{exact:true})).toBeVisible();
 const card=page.locator('[data-guest-pending]').getByRole('button',{name:'Adisyona Ekle'});
 await card.click();
 await expect(page.locator('#toast')).toContainText('QR siparişi adisyona eklendi.');
 await expect(page.locator('[data-guest-pending]')).toBeHidden();
});

test('cashier sees pickup by name and can take payment immediately without an approval',async({page})=>{
 let state='waiting'; const id='11111111-1111-4111-8111-111111111112';
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-staff'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{companyName:'Mola Cafe',staff:manager,bills:[],tableCount:12,products:[product],members:[manager],staffNames:{}}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_queue',r=>r.fulfill({json:state==='delivered'?[]:[{id,code:'11111111',name:'Ada Deniz',status:state,total:4000,createdAt:new Date().toISOString(),items:[{name:product.name,qty:1,price:4000}]}]}));
 const steps:string[]=[];
 await page.route('**/rest/v1/rpc/cafe2_pickup_step',r=>{
  const args=r.request().postDataJSON();expect(args.p_id).toBe(id);
  steps.push(args.p_step);
  state=({prepare:'preparing',ready:'ready',cash:'delivered'} as Record<string,string>)[args.p_step];return r.fulfill({json:state});
 });
 page.on('dialog',d=>d.accept());
 await page.goto(start);
 await page.getByRole('button',{name:/Gel-Al Siparişleri/}).click();
 await expect(page.getByRole('heading',{name:'Ada Deniz'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Hazırlamaya Al'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Hazır',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Nakit Alındı ve Teslim Et'}).click();
 await expect(page.getByText('Bekleyen gel-al siparişi yok.')).toBeVisible();
 expect(steps).toEqual(['cash']);
});

test('manager can print a cafe-specific pickup installation QR and its phone link opens the guide',async({page})=>{
 const code='e'.repeat(64);
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-staff'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{companyName:'Mola Cafe',staff:manager,bills:[],tableCount:12,products:[product],members:[manager],staffNames:{}}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_settings',r=>r.fulfill({json:{enabled:true,key:code}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_menu',r=>r.fulfill({json:{name:'Mola Cafe',products:[{...product,available:true}],acceptingOrders:true}}));
 await page.goto(start);
 await page.getByRole('button',{name:'Ayarlar',exact:true}).click();
 await page.getByRole('button',{name:'Gel-Al Ayarları',exact:true}).click();
 const qr=page.getByRole('img',{name:'Mola Cafe Gel-Al kurulum QR kodu'});
 await expect(qr).toBeVisible();
 const url=start+'musteri/?kafe='+code+'&kur=1';
 await expect(page.getByRole('link',{name:'Kurulum Sayfasını Aç'})).toHaveAttribute('href',url);
 await expect(page.getByRole('button',{name:'Kurulum QR Kodunu Yazdır'})).toBeVisible();
 const pixels=await qr.evaluate(async(el:HTMLImageElement)=>{
  await el.decode();
  const c=document.createElement('canvas');c.width=el.naturalWidth;c.height=el.naturalHeight;
  const ctx=c.getContext('2d')!;ctx.drawImage(el,0,0);
  return {data:Array.from(ctx.getImageData(0,0,c.width,c.height).data),width:c.width,height:c.height};
 });
 const mod=await import('jsqr');
 const decode=(typeof mod.default==='function'?mod.default:(mod.default as unknown as {default:typeof mod.default}).default);
 expect(decode(Uint8ClampedArray.from(pixels.data),pixels.width,pixels.height)?.data).toBe(url);
 await page.setViewportSize({width:390,height:844});
 await page.goto(url);
 await expect(page.getByText('Paylaş → Ana Ekrana Ekle → Ekle')).toBeVisible();
 await expect(page.getByRole('button',{name:'Yüklemeyi Başlat'})).toBeVisible();
 await page.getByRole('button',{name:'Kapat',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Mola Cafe',exact:true})).toBeVisible();
 await expect(page.getByText('Gel-al · Siparişin adına hazırlanır.')).toBeVisible();
});

test('an incoming pickup shows on the register home without opening the pickup dialog',async({page})=>{
 const id='99999999-1111-4111-8111-111111111112';
 let incoming=false;
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-staff'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{companyName:'Test Kafe',staff:manager,bills:[],tableCount:12,products:[product],members:[manager],staffNames:{}}}));
 await page.route('**/rest/v1/rpc/cafe2_pickup_queue',r=>r.fulfill({json:incoming?[{id,code:'99999999',name:'Ada Deniz',status:'waiting',total:4000,createdAt:new Date().toISOString(),items:[{name:product.name,qty:1,price:4000}]}]:[]}));
 await page.goto(start);
 await expect(page.getByRole('heading',{name:'Masalar',exact:true})).toBeVisible();
 await expect(page.locator('[data-pickup-home]')).toBeHidden();
 incoming=true;
 const banner=page.locator('[data-pickup-home]');
 await expect(banner.getByText('Ada Deniz',{exact:true})).toBeVisible({timeout:8000});
 await expect(banner).toContainText('40,00');
 await expect(banner).toContainText('Demleme Çay');
 await expect(page.locator('#modal')).toBeHidden();
});

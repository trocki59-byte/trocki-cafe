import {test,expect,type Page} from '@playwright/test';
test('masaya sipariş, parçalı ödeme, kapatma ve tema kalıcılığı',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-connection',JSON.stringify({mode:'demo'})));await page.goto('/');await expect(page.getByRole('heading',{name:'Masalar',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Masa 01',exact:false}).click();
 await page.getByRole('button',{name:'Türk Kahvesi ekle',exact:true}).click();
 await page.getByRole('button',{name:'Siparişi Kaydet',exact:false}).click();
 await expect(page.getByText('Sipariş kaydedildi.')).toBeVisible();
 await page.getByRole('button',{name:'Ödeme Al',exact:false}).click();
 await page.getByLabel('Ödeme tutarı').fill('50');await page.getByRole('button',{name:'Ödemeyi Kaydet'}).click();
 await page.getByRole('button',{name:'Ödeme Al',exact:false}).click();
 await expect(page.getByLabel('Ödeme tutarı')).toHaveValue('70');
 await page.getByRole('button',{name:'Ödemeyi Kaydet'}).click();await expect(page.getByText('Hesap kapatıldı.')).toBeVisible();
 await page.getByRole('button',{name:'Ayarlar',exact:true}).click();await page.getByRole('button',{name:'Modern & Koyu'}).click();await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
});
test('telefon: sipariş ve kurulum rehberi erişilebilir',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.addInitScript(()=>localStorage.setItem('trocki-cafe-connection',JSON.stringify({mode:'demo'})));await page.goto('/');
 await page.getByRole('button',{name:'Masa 01',exact:false}).click();
 await expect(page.getByRole('heading',{name:'Masa 01',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Çaylar',exact:true}).click();await page.getByRole('button',{name:'Demleme Çay ekle',exact:true}).click();
 await expect(page.getByRole('button',{name:'Siparişi Gör',exact:false})).toBeInViewport();
 await page.getByRole('button',{name:'Siparişi Gör',exact:false}).click();
 await expect(page.getByRole('button',{name:'Siparişi Kaydet',exact:false})).toBeInViewport();
 await page.getByRole('button',{name:'Ortak sisteme bağlan',exact:true}).click();await expect(page.getByRole('heading',{name:'Ortak sistemi kurun'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('yanıtı kaybolan ödeme, oturum hatasından sonra aynı kimlikle doğrulanır',async({page})=>{
 const {initialState,applyAction,snapshot}=await import('../src/domain/bill.ts');
 const user={id:'00000000-0000-0000-0000-000000000011',name:'Kasa',role:'cashier' as const};
 let state=applyAction(initialState(),{type:'add_order',table:1,items:[{productId:'cay',qty:2}]},user,'seed');
 const expiry=Math.floor(Date.now()/1000)+86400;
 const fakeToken=Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,exp:expiry})).toString('base64url')+'.test';
 await page.addInitScript(({token,expiry,user})=>{
  localStorage.setItem('trocki-cafe-connection',JSON.stringify({url:'https://cafe-test.supabase.co',key:'sb_publishable_test'}));
  localStorage.setItem('sb-cafe-test-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:expiry,expires_in:86400,token_type:'bearer',user:{id:user.id,email:'cashier@example.test'}}));
 },{token:fakeToken,expiry,user});
 const requestIds:string[]=[];
 await page.route('https://cafe-test.supabase.co/rest/v1/rpc/*',async route=>{
  if(route.request().url().endsWith('cafe_snapshot'))return route.fulfill({json:snapshot(state,user)});
  const body=route.request().postDataJSON();requestIds.push(body.p_request_id);
  if(requestIds.length===1){state=applyAction(state,body.p_action,user,body.p_request_id);return route.abort('failed');}
  if(requestIds.length===2)return route.fulfill({status:401,json:{code:'PGRST301',message:'JWT expired'}});
  state=applyAction(state,body.p_action,user,body.p_request_id);return route.fulfill({json:snapshot(state,user)});
 });
 await page.goto('/');await page.getByRole('button',{name:'Masa 01',exact:false}).click();
 await page.getByRole('button',{name:'Ödeme Al',exact:false}).click();await page.getByLabel('Ödeme tutarı').fill('20');await page.getByRole('button',{name:'Ödemeyi Kaydet'}).click();
 const retry=page.getByRole('button',{name:'Tekrar Dene',exact:true});await expect(retry).toBeVisible();await page.keyboard.press('Escape');await retry.click();
 await expect(retry).toBeVisible();
 await page.route('https://cafe-test.supabase.co/auth/v1/logout*',route=>route.fulfill({status:204,body:''}));
 await page.getByRole('button',{name:'Çıkış yap',exact:true}).click();await expect(retry).toHaveCount(0);
 await page.reload();await expect(retry).toBeVisible();await retry.click();await expect(retry).toHaveCount(0);
 expect(new Set(requestIds).size).toBe(1);expect(state.bills[0].payments.length).toBe(1);
});

test('Şirket Bilgileri: telefonda ad kaydedilir, görünür ve oturumda korunur',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-connection',JSON.stringify({mode:'demo'})));
 await page.goto('/');
 await page.getByRole('button',{name:'Ayarlar',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Şirket Bilgileri'})).toBeVisible();
 await page.getByLabel('Şirket Adı',{exact:true}).fill('Çınar & Ortakları <Kafe> Ltd. Şti.');
 await page.getByRole('button',{name:'Şirket Adını Kaydet'}).click();
 await expect(page.locator('.business-name')).toHaveText('Çınar & Ortakları <Kafe> Ltd. Şti.');
 await expect(page.getByLabel('Şirket Adı',{exact:true})).toHaveValue('Çınar & Ortakları <Kafe> Ltd. Şti.');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.reload();
 await expect(page.locator('.business-name')).toHaveText('Çınar & Ortakları <Kafe> Ltd. Şti.');
 await page.getByRole('button',{name:'Ayarlar',exact:true}).click();
 await page.locator('#demo-role').selectOption('waiter');
 await expect(page.locator('#company-form')).toHaveCount(0);
 await expect(page.locator('.business-name')).toHaveText('Çınar & Ortakları <Kafe> Ltd. Şti.');
});

test('ortak sistemde şirket adı kasa ve garson oturumlarına ulaşır',async({browser})=>{
 const {initialState,applyAction,snapshot}=await import('../src/domain/bill.ts');
 let state=initialState();
 const expiry=Math.floor(Date.now()/1000)+86400;
 const contexts:Page[]=[];
 try{
  const open=async(role:'manager'|'waiter',position:number)=>{
   const user={id:'00000000-0000-0000-0000-00000000000'+position,name:role,role};
   const page=await browser.newPage({viewport:{width:position===1?1200:390,height:844}});
   contexts.push(page);
   const token=Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,exp:expiry})).toString('base64url')+'.test';
   await page.addInitScript(({token,expiry,user})=>{
    localStorage.setItem('trocki-cafe-connection',JSON.stringify({url:'https://cafe-company-test.supabase.co',key:'sb_publishable_test'}));
    localStorage.setItem('sb-cafe-company-test-auth-token',JSON.stringify({access_token:token,refresh_token:'test',expires_at:expiry,expires_in:86400,token_type:'bearer',user:{id:user.id,email:user.role+'@example.test'}}));
   },{token,expiry,user});
   await page.route('https://cafe-company-test.supabase.co/rest/v1/rpc/*',async route=>{
    if(route.request().url().endsWith('cafe_action')){
     const b=route.request().postDataJSON();
     state=applyAction(state,b.p_action,user,b.p_request_id);
    }
    return route.fulfill({json:snapshot(state,user)});
   });
   await page.goto('http://127.0.0.1:3000/');
   await expect(page.getByRole('heading',{name:'Masalar',exact:true})).toBeVisible();
   return page;
  };
  const manager=await open('manager',1),waiter=await open('waiter',2);
  await expect(waiter.locator('.business-name')).toHaveText('İşletme');
  await manager.getByRole('button',{name:'Ayarlar',exact:true}).click();
  await manager.getByLabel('Şirket Adı',{exact:true}).fill('Çınar Kahve Limited Şirketi');
  await manager.getByRole('button',{name:'Şirket Adını Kaydet'}).click();
  await expect(manager.locator('.business-name')).toHaveText('Çınar Kahve Limited Şirketi');
  await expect(waiter.locator('.business-name')).toHaveText('Çınar Kahve Limited Şirketi',{timeout:10000});
  await waiter.getByRole('button',{name:'Ayarlar',exact:true}).click();
  await expect(waiter.getByRole('heading',{name:'Şirket Bilgileri'})).toHaveCount(0);
 } finally {for(const page of contexts)await page.close();}
});

test('geniş menüde fiyat düzenlenir ve yeni ürünler masaya kaydedilir',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-connection',JSON.stringify({mode:'demo'})));await page.goto('/');
 await page.getByRole('button',{name:'Ürünler',exact:true}).click();await page.getByRole('button',{name:'Poğaçalar',exact:true}).click();
 await page.getByRole('button',{name:'Patatesli Poğaça düzenle',exact:true}).click();await page.getByLabel('Fiyat (₺)',{exact:true}).fill('55');await page.getByRole('button',{name:'Ürünü Kaydet',exact:true}).click();
 await expect(page.getByText('Değişiklik kaydedildi.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Masalar',exact:true}).click();await page.getByRole('button',{name:'Masa 01',exact:false}).click();
 await page.getByRole('button',{name:'Poğaçalar',exact:true}).click();await page.getByRole('button',{name:'Patatesli Poğaça ekle',exact:true}).click();
 await page.getByRole('button',{name:'Baklavalar',exact:true}).click();await page.getByRole('button',{name:'Fıstıklı Baklava (Porsiyon) ekle',exact:true}).click();
 await page.getByRole('button',{name:'Su ve İçecekler',exact:true}).click();await page.getByRole('button',{name:'Şişe Su 500 ml ekle',exact:true}).click();
 await page.getByRole('button',{name:'Siparişi Kaydet',exact:false}).click();await expect(page.getByText('Sipariş kaydedildi.',{exact:true})).toBeVisible();
 await expect(page.locator('.order-line')).toHaveCount(3);await expect(page.locator('.total-row')).toContainText('300,00');
 for(const image of await page.locator('.product-image img').all())expect(await image.evaluate(img=>(img as HTMLImageElement).complete&&(img as HTMLImageElement).naturalWidth>0)).toBeTruthy();
});

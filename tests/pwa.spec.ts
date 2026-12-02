import {test,expect} from '@playwright/test';

test('kurulum istemi tıklamayla açılır ve giriş alanını sıfırlamaz',async({page})=>{
 await page.goto('/');await page.getByRole('heading',{name:'Hoş geldiniz.',exact:true}).waitFor();
 await page.getByLabel('E-posta',{exact:true}).fill('kasa@example.test');
 await page.evaluate(()=>{
  const event=new Event('beforeinstallprompt',{cancelable:true}) as Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string;platform:string}>};
  event.prompt=async()=>{sessionStorage.setItem('install-prompt-called','yes');};
  event.userChoice=Promise.resolve({outcome:'accepted',platform:'web'});
  window.dispatchEvent(event);
 });
 await expect(page.getByLabel('E-posta',{exact:true})).toHaveValue('kasa@example.test');
 await page.getByRole('button',{name:'Uygulamayı Yükle',exact:true}).click();
 expect(await page.evaluate(()=>sessionStorage.getItem('install-prompt-called'))).toBe('yes');
 await expect(page.getByText('Kurulumu tarayıcınızdan tamamlayın.',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));
 await expect(page.locator('.install-button')).toBeHidden();
 await expect(page.getByLabel('E-posta',{exact:true})).toHaveValue('kasa@example.test');
});

test('telefon kurulum anlatımı ve yerleşimi erişilebilir',async({page})=>{
 await page.setViewportSize({width:360,height:800});await page.goto('/');await page.getByRole('heading',{name:'Hoş geldiniz.',exact:true}).waitFor();
 await expect(page.getByRole('button',{name:'Uygulamayı Yükle',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.getByRole('button',{name:'Kurulum Rehberi',exact:true}).click();
 await page.locator('.install-card').getByRole('button',{name:'Kurulum Adımları',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Her cihazda aynı kafe.',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Android telefon',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('üretim alt dizininde kurulabilir; çevrimdışı açılışta işlem ekranı göstermez',async({page,context})=>{
 const url='http://127.0.0.1:3011/trocki-cafe/';
 await page.goto(url);await page.getByRole('heading',{name:'Hoş geldiniz.',exact:true}).waitFor();
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await page.reload();
 await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
 const manifest=await page.evaluate(async()=>{
  const link=document.querySelector<HTMLLinkElement>('link[rel=manifest]')!;return {url:link.href,data:await(await fetch(link.href)).json()};
 });
 expect(new URL(manifest.data.start_url,manifest.url).pathname).toBe('/trocki-cafe/');
 expect(new URL(manifest.data.scope,manifest.url).pathname).toBe('/trocki-cafe/');
 const cdp=await context.newCDPSession(page);const installability=await cdp.send('Page.getInstallabilityErrors');expect(installability.installabilityErrors).toEqual([]);
 const cached=await page.evaluate(async()=>{const result:string[]=[];for(const name of await caches.keys()){for(const req of await(await caches.open(name)).keys())result.push(req.url);}return result;});
 expect(cached.length).toBeGreaterThan(2);expect(cached.every(url=>url.includes('/trocki-cafe/icons/')||url.endsWith('/trocki-cafe/offline.html'))).toBeTruthy();
 await context.setOffline(true);await page.goto(url+'?source=pwa');
 await expect(page.getByRole('heading',{name:'Bağlantı yok',exact:true})).toBeVisible();
 await expect(page.locator('#login-form')).toHaveCount(0);
 await context.setOffline(false);await page.getByRole('link',{name:'Yeniden Dene',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Hoş geldiniz.',exact:true})).toBeVisible();
});

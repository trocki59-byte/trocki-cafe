import {test,expect} from '@playwright/test';
const url='http://127.0.0.1:3011/trocki-cafe/isletme/';
for(const companyName of ['Mola Cafe','Başka Kafe'])test(`ana sayfa amblemi: ${companyName}`,async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{companyName,staff:{id:'11111111-1111-4111-8111-111111111111',name:'Test Kasiyer',role:'cashier'},products:[],bills:[],tableCount:12,members:[],staffNames:{}}}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.goto(url);
 await expect(page.getByRole('heading',{name:'Masalar',exact:true})).toBeVisible();
 const logo=page.getByRole('img',{name:'Mola Cafe amblemi',exact:true});
 if(companyName==='Mola Cafe'){
  await expect(logo).toHaveAttribute("src",/mola-cafe-doga\.jpg$/);
  await expect(logo).toBeVisible();
  await expect.poll(()=>logo.evaluate((node:HTMLImageElement)=>node.naturalWidth)).toBeGreaterThan(0);
  const frame=await page.locator(".mola-cafe-frame--landscape").boundingBox();
  expect(frame).not.toBeNull();
  expect(Math.abs(frame!.width-(await page.locator('.main-shell').boundingBox())!.width)).toBeLessThanOrEqual(1);
  const topbar=await page.locator('.topbar').boundingBox();
  expect(Math.abs(topbar!.y+topbar!.height-frame!.y)).toBeLessThanOrEqual(1);
  expect(frame!.width-(await logo.boundingBox())!.width).toBeLessThanOrEqual(3);
  expect((await logo.boundingBox())!.y).toBeLessThan((await page.getByRole('heading',{name:'Masalar',exact:true}).boundingBox())!.y);
  await page.setViewportSize({width:1440,height:900});
  const desktop=await page.locator('.mola-cafe-frame--landscape').boundingBox();
  expect(desktop!.width).toBeGreaterThan(800);
  expect(Math.abs(desktop!.width-(await page.locator('.main-shell').boundingBox())!.width)).toBeLessThanOrEqual(1);
  expect(desktop!.width-(await logo.boundingBox())!.width).toBeLessThanOrEqual(3);
  await page.getByRole('button',{name:'Ürünler',exact:true}).click();await expect(logo).toHaveCount(0);
 }else await expect(logo).toHaveCount(0);
});

test('manager can upload a company emblem in settings and see it on the home page',async({page})=>{
 const staff={id:'11111111-1111-4111-8111-111111111111',name:'Test Yönetici',role:'manager'};
 let snapshot={companyName:'Yeni Kafe',companyInfo:{name:'Yeni Kafe',address:'Örnek adres'},companyLogoVersion:'',staff,products:[],bills:[],tableCount:12,members:[staff],staffNames:{}};
 let logo='';
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:snapshot}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.route('**/rest/v1/rpc/cafe2_company_logo',r=>r.fulfill({json:logo}));
 await page.route('**/rest/v1/rpc/cafe2_update_company_logo',r=>{
  const a=r.request().postDataJSON().a;
  expect(a.type).toBe('set_company_details');
  expect(a.logo).toMatch(/^data:image\/jpeg;base64,\/9j\//);
  logo=a.logo;snapshot={...snapshot,companyLogoVersion:'c'.repeat(64)};
  return r.fulfill({json:snapshot});
 });
 await page.goto(url);
 await page.getByRole('button',{name:'Ayarlar',exact:true}).click();
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=24;c.height=12;return c.toDataURL().split(',')[1];});
 await page.getByLabel('Şirket amblemi (isteğe bağlı)',{exact:true}).setInputFiles({name:'amblem.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.getByRole('button',{name:'Şirket Bilgilerini Kaydet'}).click();
 await expect(page.locator('#toast')).toContainText('Değişiklik kaydedildi.');
 await page.getByRole('button',{name:'Masalar',exact:true}).click();
 await expect(page.getByRole('img',{name:'Yeni Kafe amblemi'})).toBeVisible();
 await expect(page.getByRole('img',{name:'Yeni Kafe amblemi'})).toHaveAttribute('src',logo);
});

test('Mola Cafe custom landscape stays full-bleed when loaded from company settings',async({page})=>{
 const {readFile}=await import('node:fs/promises');
 const jpeg=await readFile(new URL('../public/images/mola-cafe-doga.jpg',import.meta.url));
 const logo='data:image/jpeg;base64,'+jpeg.toString('base64');
 const staff={id:'11111111-1111-4111-8111-111111111111',name:'Kasiyer',role:'cashier'};
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{staff,companyName:'Mola Cafe',companyLogoVersion:'d'.repeat(64),products:[],bills:[],tableCount:12,members:[],staffNames:{}}}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.route('**/rest/v1/rpc/cafe2_company_logo',r=>r.fulfill({json:logo}));
 await page.setViewportSize({width:1440,height:900});
 await page.goto(url);
 const frame=page.locator('.main-shell > .mola-cafe-frame--landscape');
 const image=frame.getByRole('img',{name:'Mola Cafe amblemi'});
 await expect(image).toBeVisible();
 await expect.poll(()=>image.evaluate((e:HTMLImageElement)=>e.naturalWidth)).toBeGreaterThan(0);
 expect((await image.boundingBox())!.width).toBe((await page.locator('.main-shell').boundingBox())!.width);
});

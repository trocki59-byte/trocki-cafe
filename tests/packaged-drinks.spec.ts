import {test,expect} from '@playwright/test';
const products=[
 {id:'kola',name:'Kola (Kutu) 330 ml',category:'Su ve İçecekler',price:6500,active:true,icon:'drink'},
 {id:'visne-suyu-karton-200',name:'Vişne Suyu (Karton) 200 ml',category:'Su ve İçecekler',price:4500,active:true,icon:'drink'},
 {id:'maden-suyu-sade',name:'Sade Maden Suyu (Şişe)',category:'Su ve İçecekler',price:3500,active:true,icon:'drink'},
 {id:'limonata',name:'Limonata',category:'Su ve İçecekler',price:7500,active:true,icon:'drink'}
];
test('packaged drinks appear in their dedicated filters with packaging photos',async({page})=>{
 const staff={id:'11111111-1111-4111-8111-111111111111',name:'Test Yönetici',role:'manager'};
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{staff,companyName:'Mola Cafe',bills:[],members:[],staffNames:{},tableCount:12,products}}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.goto('http://127.0.0.1:3011/trocki-cafe/isletme/');
 await page.locator('nav').getByRole('button',{name:'Ürünler',exact:true}).click();
 await page.getByRole('button',{name:'Kutu İçecekler',exact:true}).click();
 await expect(page.locator('.product-card')).toHaveCount(1);
 const kola=page.getByRole('button',{name:/Kola .*düzenle/});
 await expect(kola.locator('.drink-pack-shot')).toBeVisible();
 const bg=await kola.locator('.drink-pack-shot').evaluate(el=>getComputedStyle(el).backgroundImage);
 expect(bg).toContain('icecek-ambalajlari.webp');
 expect((await page.request.get(bg.slice(5,-2))).ok()).toBe(true);
 await page.getByRole('button',{name:'Karton Meyve Suyu',exact:true}).click();
 await expect(page.locator('.product-card')).toHaveCount(1);
 await expect(page.getByRole('button',{name:/Vişne Suyu .*düzenle/}).locator('.drink-pack-shot')).toBeVisible();
 await page.getByRole('button',{name:'Şişe Maden Suları',exact:true}).click();
 await expect(page.locator('.product-card')).toHaveCount(1);
 await expect(page.locator('.drink-pack-shot--extra')).toBeVisible();
 const extraBg=await page.locator('.drink-pack-shot--extra').evaluate(el=>getComputedStyle(el).backgroundImage);
 expect(extraBg).toContain('markali-kutular-ve-maden-sulari.webp');
 expect((await page.request.get(extraBg.slice(5,-2))).ok()).toBe(true);
 await page.locator('nav').getByRole('button',{name:'Masalar',exact:true}).click();
 await page.getByRole('button',{name:'Kutu İçecekler',exact:true}).click();
 await expect(page.getByRole('button',{name:/Kola .*ekle/})).toBeVisible();
});

test('the supplied can photos load on their named product cards',async({page})=>{
 const brands=[['coca-cola-kutu-250','Coca-Cola (Kutu) 250 ml','coca-cola-kutu'],['pepsi-kutu','Pepsi (Kutu)','pepsi-kutu'],['fanta-kutu-330','Fanta Portakal (Kutu) 330 ml','fanta-kutu'],['lipton-seftali-kutu','Lipton Şeftalili Soğuk Çay (Kutu)','lipton-seftali-kutu']];
 const staff={id:'11111111-1111-4111-8111-111111111111',name:'Test Yönetici',role:'manager'};
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{staff,companyName:'Mola Cafe',bills:[],members:[],staffNames:{},tableCount:12,products:brands.map(([id,name])=>({...products[0],id,name}))}}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.goto('http://127.0.0.1:3011/trocki-cafe/isletme/');
 await page.locator('nav').getByRole('button',{name:'Ürünler',exact:true}).click();
 await page.getByRole('button',{name:'Kutu İçecekler',exact:true}).click();
 for(const [,name,file] of brands){
  const photo=page.getByRole('button',{name:name+' düzenle',exact:true}).locator('.drink-pack-photo');
  await expect(photo).toHaveAttribute('src','./images/'+file+'.webp');
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(()=>photo.evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(0);
 }
});

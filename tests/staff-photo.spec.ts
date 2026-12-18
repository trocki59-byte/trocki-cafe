import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
const photo=readFileSync(new URL('./company-preview.test.ts',import.meta.url),'utf8').match(/photo:'(data:image\/jpeg;base64,[^']+)'/)![1];
const manager={id:'11111111-1111-4111-8111-111111111111',name:'Test Yönetici',role:'manager'};
const waiter={id:'22222222-2222-4222-8222-222222222222',name:'Test Garson',role:'waiter'};
const noPhoto={id:'33333333-3333-4333-8333-333333333333',name:'Fotoğrafsız',role:'waiter'};
const url='http://127.0.0.1:3011/trocki-cafe/isletme/';
for(const mobile of [false,true])test(mobile?'Garson telefonda kendi fotoğrafını büyütür':'Yönetici raporda ve personel kartında fotoğrafı büyütür',async({page})=>{
 const staff=mobile?waiter:manager;
 const at=new Date().toISOString();
 await page.setViewportSize(mobile?{width:390,height:844}:{width:1280,height:800});
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{staff,companyName:'Test Kafe',bills:[{id:'bill',table:1,closedAt:at,items:[{productId:'cay',name:'Çay',qty:1,price:1000,createdBy:waiter.id,createdByName:waiter.name}],payments:[]}],products:[],tableCount:12,staffNames:{[waiter.id]:waiter.name},members:mobile?[]:[manager,waiter,noPhoto]}}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{[waiter.id]:photo}}));
 await page.route('**/rest/v1/rpc/cafe2_read_profile',r=>r.fulfill({json:{phone:'',email:'',address:'',photo}}));
 await page.goto(url);
 if(!mobile)await page.getByRole('button',{name:'Raporlar',exact:true}).click();
 const zoom=page.getByRole('button',{name:'Test Garson: Fotoğrafı büyüt',exact:true});
 await zoom.click();
 const preview=page.getByRole('dialog',{name:'Test Garson',exact:true});
 await expect(preview).toBeVisible();
 await expect(preview.locator('img')).toHaveAttribute('src',photo);
 expect((await preview.locator('img').boundingBox())!.width).toBeGreaterThan(250);
 if(mobile){
  await preview.getByRole('button',{name:'Fotoğrafı kapat'}).click();
  await expect(preview).toBeHidden();
 }else{
  await expect(page.locator('details').filter({hasText:'Test Garson'})).not.toHaveAttribute('open','');
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  await expect(zoom).toBeFocused();
  await page.getByRole('button',{name:'Ayarlar',exact:true}).click();
  await expect(page.getByRole('button',{name:'Fotoğrafsız: Fotoğrafı büyüt'})).toHaveCount(0);
  await page.locator('.member').filter({hasText:'Test Garson'}).getByRole('button',{name:'Personel Kartı'}).click();
  const card=page.locator('#modal');
  await card.getByRole('button',{name:'Test Garson: Fotoğrafı büyüt'}).click();
  await expect(preview).toBeVisible();
  await preview.getByRole('button',{name:'Fotoğrafı kapat'}).click();
  await expect(card.getByRole('heading',{name:'Personeli Düzenle'})).toBeVisible();
 }
});

test('names carry the explicit role beside them in the staff list and active identity',async({page})=>{
 const employees=[{...manager,name:'Ayşe Kaya'},{...waiter,name:'Can Kaya'},{...noPhoto,name:'Deniz Kaya',role:'cashier'}];
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:{staff:employees[0],companyName:'Test Kafe',bills:[],products:[],tableCount:12,staffNames:{},members:employees}}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.goto(url);
 await expect(page.locator('.profile .staff-name-line')).toHaveText(/Ayşe Kaya.*Yönetici/);
 await page.getByRole('button',{name:'Ayarlar',exact:true}).click();
 for(const [name,role] of [['Ayşe Kaya','Yönetici'],['Deniz Kaya','Kasiyer'],['Can Kaya','Garson']]){
  const line=page.locator('.member .staff-name-line').filter({hasText:name});
  await expect(line.getByText(role,{exact:true})).toBeVisible();
 }
});

import {test,expect} from '@playwright/test';
const url='http://127.0.0.1:3011/trocki-cafe/isletme/';
const cashier={id:'11111111-1111-4111-8111-111111111111',name:'Test Kasiyer',role:'cashier'};
const product={id:'cay',name:'Çay',category:'Çaylar',price:3000,active:true,icon:'tea',stock:4};
function state(staff=cashier){return {staff,companyName:'Test Kafe',tableCount:12,bills:[],members:[],staffNames:{[staff.id]:staff.name},products:[product]};}
test('cashier can sell from the counter without changing the table draft',async({page})=>{
 let sent=0;let snapshot=state();
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:snapshot}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.route('**/rest/v1/rpc/cafe2_counter_sale',r=>{
  sent++;
  const a=r.request().postDataJSON().a;
  expect(a).toEqual({type:'counter_sale',items:[{productId:'cay',qty:2,note:''}],method:'card',expectedTotal:6000});
  const at=new Date().toISOString();
  snapshot={...state(),products:[{...product,stock:2}],bills:[{id:'sale',table:null,closedAt:at,openedAt:at,items:[{...product,productId:'cay',qty:2,createdBy:cashier.id,createdByName:cashier.name}],payments:[{id:'r',amount:6000,method:'card',at,createdBy:cashier.id,createdByName:cashier.name}]}]} as typeof snapshot;
  return r.fulfill({json:snapshot});
 });
 await page.setViewportSize({width:390,height:844});
 await page.goto(url);
 await page.getByRole('button',{name:'Çay ekle',exact:true}).click();
 await page.locator('nav').getByRole('button',{name:'Tezgâh Satışı',exact:true}).click();
 await page.getByRole('button',{name:'Çay ekle',exact:true}).click();
 await page.getByRole('button',{name:'Çay ekle',exact:true}).click();
 await page.getByRole('button',{name:/Ödeme Al/}).click();
 await page.getByRole('radio',{name:'Kart',exact:true}).check();
 await page.getByRole('button',{name:'Satışı Tamamla'}).click();
 await expect(page.locator('#toast')).toContainText('Tezgâh satışı kaydedildi.');
 await expect(page.getByRole('button',{name:/Ödeme Al/})).toHaveCount(0);
 expect(sent).toBe(1);
 await page.getByRole('button',{name:'Raporlar',exact:true}).click();
 await expect(page.getByRole('cell',{name:'Tezgâh',exact:true}).first()).toBeVisible();
 await expect(page.getByRole('cell',{name:'Test Kasiyer',exact:true}).first()).toBeVisible();
 await page.locator('nav').getByRole('button',{name:'Masalar',exact:true}).click();
 await expect(page.getByRole('button',{name:/Siparişi Kaydet.*30/})).toBeVisible();
});
test('waiter has no counter sale entry point',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/cafe2_snapshot',r=>r.fulfill({json:state({...cashier,name:'Test Garson',role:'waiter'})}));
 await page.route('**/rest/v1/rpc/cafe2_staff_avatars',r=>r.fulfill({json:{}}));
 await page.goto(url);
 await expect(page.getByRole('heading',{name:'Masalar',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Tezgâh Satışı',exact:true})).toHaveCount(0);
});

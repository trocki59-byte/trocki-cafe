import {test,expect} from '@playwright/test';
const url='http://127.0.0.1:3011/trocki-cafe/isletme/';
test('cashier sees local cash sale during outage, no card offered, reconnect sends it once',async({page,context})=>{
 const staff={id:'11111111-1111-4111-8111-111111111111',name:'Test Kasiyer',role:'cashier'};
 const product={id:'cay',name:'Çay',category:'Çaylar',price:3000,active:true,icon:'tea',stock:4};
 const state={staff,companyName:'Test Kafe',tableCount:12,bills:[],members:[],products:[product]};
 const calls:any[]=[];
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-company-device-v1','test-device'));
 await page.route('**/rest/v1/rpc/*',r=>{
  const n=r.request().url().split('/').pop();
  if(n==='cafe2_snapshot')return r.fulfill({json:state});
  if(n==='cafe2_offline_cash_sale'){calls.push(r.request().postDataJSON());return r.fulfill({json:state});}
  if(n==='cafe2_register_presence')return r.fulfill({json:true});
  if(n==='cafe2_guest_queue')return r.fulfill({json:[]});
  return r.fulfill({json:{}});
 });
 await page.goto(url);
 await expect(page.locator('.connection')).toContainText('Bağlı');
 await page.locator('nav').getByRole('button',{name:'Tezgâh Satışı',exact:true}).click();
 await context.setOffline(true);
 await expect(page.locator('.connection')).toContainText('Bağlantı yok');
 await page.getByRole('button',{name:'Çay ekle',exact:true}).click();
 await page.getByRole('button',{name:/Ödeme Al/}).click();
 await expect(page.getByRole('radio',{name:'Kart',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Nakit Satışı Bu Cihaza Kaydet'}).click();
 await expect(page.locator('.pending-banner')).toContainText('1 nakit satış bu cihazda');
 expect(calls).toHaveLength(0);
 await context.setOffline(false);
 await expect.poll(()=>calls.length).toBe(1);
 expect(calls[0].a).toMatchObject({method:'cash',expectedTotal:3000});
 expect(calls[0].request_id).toMatch(/^[0-9a-f-]{36}$/);
 await expect(page.locator('.pending-banner')).toHaveCount(0);
});

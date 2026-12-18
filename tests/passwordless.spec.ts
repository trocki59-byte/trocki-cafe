import {test,expect} from '@playwright/test';
test('giriş yalnızca kayıtlı e-posta bağlantısıyla yapılır',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-connection',JSON.stringify({url:'https://cafe-login-test.supabase.co',key:'sb_publishable_test'})));
 let body:any,redirect:string|null=null;
 await page.route('https://cafe-login-test.supabase.co/auth/v1/otp*',async route=>{
  body=route.request().postDataJSON();
  redirect=new URL(route.request().url()).searchParams.get('redirect_to');
  return route.fulfill({json:{}});
 });
 await page.goto('/');
 await expect(page.locator('input[type=password]')).toHaveCount(0);
 await page.getByLabel('E-posta').fill('owner@example.test');
 await page.getByRole('button',{name:'Giriş Bağlantısı Gönder'}).click();
 await expect(page.locator('#login-form [role=status]')).toContainText('giriş bağlantısı gönderildi');
 expect(body.email).toBe('owner@example.test');
 expect(body.create_user).toBe(false);
 expect(redirect).toBe('http://127.0.0.1:3000/');
 await expect(page.getByRole('heading',{name:'Masalar',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Personel şifresiyle giriş'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Şifremi unuttum'})).toHaveCount(0);
});
test('eski şifre bağlantısı da yalnızca e-posta girişini gösterir',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-connection',JSON.stringify({url:'https://cafe-recovery-test.supabase.co',key:'sb_publishable_test'})));
 await page.goto('/?sifre=1');
 await expect(page.getByLabel('E-posta',{exact:true})).toBeVisible();
 await expect(page.locator('input[type=password]')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Giriş Bağlantısı Gönder'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Yeni şifre belirle'})).toHaveCount(0);
});

test('cihaz giriş bağlantısı tıklama olmadan kullanılmaz ve URL temizlenir',async({page})=>{let calls=0;await page.route('https://stpusxgkmfdgczjmzxgw.supabase.co/functions/v1/cafe-device-login',route=>{calls++;return route.fulfill({status:403,json:{error:'Expired or used link'}});});await page.goto('/#device_login=11111111-1111-1111-1111-11111111111122222222-2222-2222-2222-222222222222');await expect(page.getByRole('heading',{name:'Güvenli cihaz girişi'})).toBeVisible();expect(new URL(page.url()).hash).toBe('');expect(calls).toBe(0);await page.getByRole('button',{name:'Troçki Cafe’ye Gir'}).click();await expect(page.getByRole('alert')).toContainText('Cihaz bağlantısı');expect(calls).toBe(1);});

import {test,expect} from '@playwright/test';
test('kişisel cihazda şifre alanı yok, mevcut personel girişi korunur',async({page})=>{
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
 await page.getByRole('button',{name:'Personel şifresiyle giriş'}).click();
 await expect(page.getByLabel('Şifre',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Şifresiz giriş'}).click();
 await expect(page.locator('input[type=password]')).toHaveCount(0);
});
test('şifre sıfırlama yalnızca kayıtlı hesaba bağlantı gönderir',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-connection',JSON.stringify({url:'https://cafe-recovery-test.supabase.co',key:'sb_publishable_test'})));
 let email='';
 await page.route('https://cafe-recovery-test.supabase.co/auth/v1/recover*',route=>{email=route.request().postDataJSON().email;return route.fulfill({json:{}});});
 await page.goto('/?sifre=1');
 await expect(page.getByRole('heading',{name:'Yeni şifre belirle'})).toHaveCount(0);
 await page.getByLabel('E-posta').fill('owner@example.test');
 await page.getByRole('button',{name:'Şifre Sıfırlama Bağlantısı Gönder'}).click();
 await expect(page.locator('#login-form [role=status]')).toContainText('şifre sıfırlama bağlantısı gönderildi');
 expect(email).toBe('owner@example.test');
});

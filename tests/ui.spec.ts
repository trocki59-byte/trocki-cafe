import {test,expect} from '@playwright/test';
test('masaya sipariş, parçalı ödeme, kapatma ve tema kalıcılığı',async({page})=>{
 await page.goto('/');await expect(page.getByRole('heading',{name:'Masalar',exact:true})).toBeVisible();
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
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await page.getByRole('button',{name:'Masa 01',exact:false}).click();
 await expect(page.getByRole('heading',{name:'Masa 01',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Çaylar',exact:true}).click();await page.getByRole('button',{name:'Demleme Çay ekle',exact:true}).click();
 await expect(page.getByRole('button',{name:'Siparişi Gör',exact:false})).toBeInViewport();
 await page.getByRole('button',{name:'Siparişi Gör',exact:false}).click();
 await expect(page.getByRole('button',{name:'Siparişi Kaydet',exact:false})).toBeInViewport();
 await page.getByRole('button',{name:'Ortak sisteme bağlan',exact:true}).click();await expect(page.getByRole('heading',{name:'Ortak sistemi kurun'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

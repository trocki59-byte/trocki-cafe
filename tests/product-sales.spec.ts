import {test,expect} from '@playwright/test';

test('Ürün Satışları telefonda kapalı hesabı sayar, açık hesabı dışarıda bırakır ve tarih seçtirir',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>localStorage.setItem('trocki-cafe-connection',JSON.stringify({mode:'demo'})));
 await page.goto('/');
 const add=async(table:string,num:number,close:boolean)=>{
  await page.getByRole('button',{name:table,exact:false}).click();
  for(let i=0;i<num;i++)await page.getByRole('button',{name:'Türk Kahvesi ekle',exact:true}).click();
  await page.getByRole('button',{name:'Siparişi Kaydet',exact:false}).click();
  if(close){
   await page.getByRole('button',{name:'Ödeme Al',exact:false}).click();
   await page.getByRole('button',{name:'Ödemeyi Kaydet'}).click();
   await expect(page.getByText('Hesap kapatıldı.')).toBeVisible();
  }
 };
 await add('Masa 01',2,true);
 await add('Masa 04',1,true);
 await add('Masa 08',1,false);
 await page.getByRole('button',{name:'Raporlar',exact:true}).click();
 const report=page.getByRole('region',{name:'Ürün Satışları'});
 await expect(report.getByRole('row').filter({hasText:'Türk Kahvesi'}).getByRole('cell').last()).toHaveText('3');
 await expect(report.getByText('3 adet')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await report.getByLabel('Satış tarihi').fill('2000-01-01');
 await report.getByRole('button',{name:'Göster'}).click();
 await expect(report.getByText('Bu tarihte ürün satışı yok.')).toBeVisible();
});

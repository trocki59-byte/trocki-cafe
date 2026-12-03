import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,initialState,categories} from '../src/domain/bill.ts';
import {menuAdditions,mergeMenuProducts} from '../src/domain/catalog.ts';
const manager={id:'manager',name:'Yönetici',role:'manager' as const};
test('geniş menü istenen grupları ve çeşitleri içerir',()=>{
 const state=initialState();
 for(const category of ['Poğaçalar','Simit ve Açma','Börekler','Pizzalar','Tuzlu Kurabiyeler','Tatlı Kurabiyeler','Baklavalar','Su ve İçecekler'])assert.ok(categories.includes(category));
 for(const name of ['Zeytinli Poğaça','Patatesli Poğaça','Kıymalı Poğaça','Simit','Sade Açma','Kıymalı Börek (Porsiyon)','Patatesli Börek (Porsiyon)','Margherita Pizza','Fıstıklı Baklava (Porsiyon)','Espresso','Cold Brew','Şişe Su 500 ml','Kola 330 ml'])assert.ok(state.products.some(p=>p.name===name),name);
 assert.equal(new Set(state.products.map(p=>p.id)).size,state.products.length);
 assert.ok(menuAdditions.every(p=>p.active&&Number.isInteger(p.price)&&p.price>0));
});
test('menü eklemeleri mevcut özel ürünleri ve değişen fiyatları korur',()=>{
 const first=menuAdditions[0];const custom={id:'custom-cay',name:'Çay',category:'Çaylar',price:1500,active:true,icon:'tea'};
 const existing=[custom,{...first,price:12345,active:false}];const result=mergeMenuProducts(existing);
 assert.deepEqual(result.find(p=>p.id===custom.id),custom);assert.deepEqual(result.find(p=>p.id===first.id),existing[1]);
 assert.equal(mergeMenuProducts(result).length,result.length);
});
test('yönetici yeni grupta fiyat düzenler; kayıtlı sipariş fiyatı korunur',()=>{
 let s=initialState();const product=s.products.find(p=>p.id==='pogaca-zeytinli')!;
 s=applyAction(s,{type:'add_order',table:1,items:[{productId:product.id,qty:1}]},manager,'a');
 const oldPrice=s.bills[0].items[0].price;
 s=applyAction(s,{type:'save_product',product:{...product,price:7000}},manager,'b');
 assert.equal(s.bills[0].items[0].price,oldPrice);assert.equal(s.products.find(p=>p.id===product.id)?.price,7000);
});

test('Türkçe büyük/küçük harfli özel ürün ikinci kez eklenmez',()=>{
 const custom={id:'owner-baklava',name:'FISTIKLI BAKLAVA (PORSİYON)',category:'Baklavalar',price:12345,active:true,icon:'baklava'};
 const result=mergeMenuProducts([custom]);assert.deepEqual(result.find(p=>p.id===custom.id),custom);assert.ok(!result.some(p=>p.id==='baklava-fistikli'));
});

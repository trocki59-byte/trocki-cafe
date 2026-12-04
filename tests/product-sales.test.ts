import test from 'node:test';
import assert from 'node:assert/strict';
import type {Bill, Item} from '../src/domain/bill.ts';
import {businessDate, productSalesForDate} from '../src/domain/product-sales.ts';

const item=(productId:string,name:string,qty:number):Item=>({id:productId,productId,name,qty,price:15000,note:'',createdBy:'cashier'});
const bill=(id:string,closedAt:string|null,items:Item[]):Bill=>({id,table:1,closedAt,items,openedAt:'2026-12-03T18:00:00Z',payments:[]});

test('groups paid/closed item quantities by product ID on the selected Istanbul day',()=>{
 const list=[
  bill('a','2026-12-03T21:00:00Z',[item('cay','Eski çay adı',2),item('cay','Eski çay adı',1),item('silindi','İptal',0)]),
  bill('b','2026-12-04T12:00:00Z',[item('cay','Demleme Çay',3),item('latte','Latte',2),item('latte-2','Latte',1)]),
  bill('c','2026-12-03T20:59:59Z',[item('cay','Demleme Çay',50)]),
  bill('d','2026-12-04T21:00:00Z',[item('cay','Demleme Çay',40)]),
  bill('open',null,[item('cay','Demleme Çay',30)])
 ];
 assert.equal(businessDate('2026-12-03T21:00:00Z'),'2026-12-04');
 assert.deepEqual(productSalesForDate(list,'2026-12-04'),[
  {productId:'cay',name:'Demleme Çay',qty:6},
  {productId:'latte',name:'Latte',qty:2},
  {productId:'latte-2',name:'Latte',qty:1},
 ]);
 assert.deepEqual(productSalesForDate(list,'2026-12-02'),[]);
 assert.deepEqual(productSalesForDate([...list].reverse(),'2026-12-04'),productSalesForDate(list,'2026-12-04'));
});

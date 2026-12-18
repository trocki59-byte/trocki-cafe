import test from 'node:test';
import assert from 'node:assert/strict';
import type {Bill} from '../src/domain/bill.ts';
import {detailedStaffReport} from '../src/domain/staff-reports.ts';
test('staff report separates seller attribution, cashier receipts, partials, and Istanbul date boundaries',()=>{
const at='2026-12-17T22:04:00Z', before='2026-12-17T20:58:00Z';
const bills:Bill[]=[
 {id:'a',table:3,openedAt:before,closedAt:at,items:[
  {id:'i',productId:'cay',name:'Çay',qty:2,price:3000,note:'',createdBy:'w',createdByName:'Yağmur Derin'},
  {id:'ii',productId:'k',name:'Kahve',qty:1,price:8000,note:'',createdBy:'w2',createdByName:'Deniz Kaya'},
  {id:'void',productId:'x',name:'İptal',qty:0,price:9999,note:'',createdBy:'w'}
 ],payments:[
  {id:'p0',amount:1000,method:'cash',at:before,createdBy:'c',createdByName:'Ayşe Acar'},
  {id:'p1',amount:3000,method:'cash',at,createdBy:'c',createdByName:'Ayşe Acar'},
  {id:'p2',amount:10000,method:'card',at,createdBy:'c2'}
 ]},
 {id:'b',table:4,openedAt:at,closedAt:null,items:[
  {id:'iii',productId:'cay',name:'Çay',qty:3,price:3000,note:'',createdBy:'w'}
 ],payments:[{id:'p3',amount:1000,method:'card',at,createdBy:'c',createdByName:'Ayşe Acar'}]}
];
const names={c:'Sonradan değişen isim',c2:'Ali Yılmaz',w:'Sonradan değişen garson'};
const r=detailedStaffReport(bills,'2026-12-18',names);
assert.equal(r.sales.length,2);assert.equal(r.sales.find(x=>x.name==='Yağmur Derin')?.amount,6000);
assert.deepEqual(r.sales.find(x=>x.name==='Yağmur Derin')?.rows.map(x=>[x.table,x.name,x.price,x.qty]),[[3,'Çay',3000,2]]);
assert.equal(r.payments.length,3);
assert.deepEqual(r.cashiers.find(x=>x.name==='Ayşe Acar'),{id:'c',name:'Ayşe Acar',cash:3000,card:1000,total:4000,count:2});
assert.equal(r.cashiers.find(x=>x.name==='Ali Yılmaz')?.card,10000);
const prior=detailedStaffReport(bills,'2026-12-17',names);
assert.equal(prior.sales.length,0);assert.equal(prior.cashiers[0].cash,1000);
});

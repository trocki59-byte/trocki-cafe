import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, initialState, remainingBalance, parseMoney, snapshot } from '../src/domain/bill.ts';
const admin = {id:'admin', name:'Yönetici', role:'manager' as const};
const waiter = {id:'waiter', name:'Garson', role:'waiter' as const};
function order(state=initialState()) { return applyAction(state, {type:'add_order', table:1, items:[{productId:'turk-kahvesi',qty:2,note:'Az şekerli'}]}, admin, 'order1'); }
test('sipariş fiyatını saklar ve parçalı ödeme bakiyesini hesaplar',()=>{
 let s=order(); const bill=s.bills[0]; assert.equal(remainingBalance(bill),24000);
 s=applyAction(s,{type:'save_product',product:{...s.products.find(p=>p.id==='turk-kahvesi')!,price:15000}},admin,'price');
 assert.equal(remainingBalance(s.bills[0]),24000);
 s=applyAction(s,{type:'pay',billId:bill.id,amount:10000,method:'cash'},admin,'pay1');
 assert.equal(remainingBalance(s.bills[0]),14000); assert.equal(s.bills[0].closedAt,null);
 s=applyAction(s,{type:'pay',billId:bill.id,amount:14000,method:'card'},admin,'pay2');
 assert.ok(s.bills[0].closedAt); assert.equal(remainingBalance(s.bills[0]),0);
});
test('ödeme tekrarında ikinci tahsilat oluşmaz; farklı veriyle tekrar reddedilir',()=>{
 let s=order(); const a={type:'pay',billId:s.bills[0].id,amount:10000,method:'cash'} as const;
 s=applyAction(s,a,admin,'same'); s=applyAction(s,a,admin,'same'); assert.equal(s.bills[0].payments.length,1);
 assert.throws(()=>applyAction(s,{...a,amount:5000},admin,'same'));
});
test('geçersiz ödeme, garson tahsilatı ve ücret altına sipariş azaltma reddedilir',()=>{
 let s=order(); const billId=s.bills[0].id;
 for(const amount of [0,-1,24001,1.5,NaN]) assert.throws(()=>applyAction(s,{type:'pay',billId,amount,method:'cash'},admin,`x${amount}`));
 assert.throws(()=>applyAction(s,{type:'pay',billId,amount:100,method:'cash'},waiter,'bad'));
 s=applyAction(s,{type:'pay',billId,amount:20000,method:'cash'},admin,'valid');
 assert.throws(()=>applyAction(s,{type:'change_item',billId,itemId:s.bills[0].items[0].id,qty:1},admin,'less'));
});
test('siparişler birikir, kapalı hesaba değişiklik yapılamaz ve dolu masa silinmez',()=>{
 let s=order(); s=applyAction(s,{type:'add_order',table:1,items:[{productId:'cay',qty:1,note:''}]},waiter,'order2');
 assert.equal(s.bills.length,1); assert.equal(remainingBalance(s.bills[0]),28000);
 assert.throws(()=>applyAction(s,{type:'set_tables',count:0},admin,'tables'));
 assert.throws(()=>applyAction(s,{type:'add_order',table:30,items:[{productId:'cay',qty:1}]},admin,'badtable'));
 assert.throws(()=>applyAction(s,{type:'add_order',table:1,items:[{productId:'cay',qty:0}]},admin,'badqty'));
 s=applyAction(s,{type:'pay',billId:s.bills[0].id,amount:28000,method:'card'},admin,'close');
 assert.throws(()=>applyAction(s,{type:'change_item',billId:s.bills[0].id,itemId:s.bills[0].items[0].id,qty:3},admin,'closed'));
 assert.equal(snapshot(s,waiter).bills.length,0);
});
test('para girişi kuruşa tam çevrilir',()=>{
 assert.equal(parseMoney('120,50'),12050); assert.equal(parseMoney('0.29'),29);
 for(const value of ['','1.234','abc','-2','1e3']) assert.throws(()=>parseMoney(value));
});
test('iki cihazın adet artırması mevcut değere atomik eklenir',()=>{
 let s=order();const billId=s.bills[0].id,itemId=s.bills[0].items[0].id;
 s=applyAction(s,{type:'change_item',billId,itemId,delta:1},waiter,'plus1');
 s=applyAction(s,{type:'change_item',billId,itemId,delta:1},waiter,'plus2');
 assert.equal(s.bills[0].items[0].qty,4);
 assert.throws(()=>applyAction(s,{type:'change_item',billId,itemId,delta:-1},waiter,'minus'));
});
test('ürün kimliği HTML içeriği olamaz',()=>{
 assert.throws(()=>applyAction(initialState(),{type:'save_product',product:{id:'x" onclick="alert(1)',name:'Test',category:'Kahveler',price:100,active:true,icon:'coffee'}},admin,'malicious'));
});

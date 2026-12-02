import test from 'node:test';
import assert from 'node:assert/strict';
import {applyAction,initialState,snapshot} from '../src/domain/bill.ts';

test('company name: manager only, survives ordinary transactions, and is read by staff',()=>{
 const manager={id:'manager',name:'Yönetici',role:'manager' as const};
 const waiter={id:'waiter',name:'Garson',role:'waiter' as const};
 const cashier={id:'cashier',name:'Kasa',role:'cashier' as const};
 const start=initialState();
 const change={type:'set_company_name' as const,name:'  Çınar & Ortakları Ltd. Şti.  '};
 assert.throws(()=>applyAction(start,change,waiter,'w'),/yönetici/);
 assert.throws(()=>applyAction(start,change,cashier,'c'),/yönetici/);
 assert.throws(()=>applyAction(start,{...change,name:'x'.repeat(101)},manager,'long'),/100/);
 assert.throws(()=>applyAction(start,{...change,name:'Bir\nİki'},manager,'control'),/geçersiz/);
 let state=applyAction(start,change,manager,'rename');
 assert.equal(snapshot(state,waiter).companyName,'Çınar & Ortakları Ltd. Şti.');
 assert.strictEqual(applyAction(state,change,manager,'rename'),state);
 state=applyAction(state,{type:'add_order',table:1,items:[{productId:'cay',qty:1}]},waiter,'order');
 assert.equal(snapshot(state,cashier).companyName,'Çınar & Ortakları Ltd. Şti.');
 state=applyAction(state,{type:'set_company_name',name:'  '},manager,'reset');
 assert.equal(snapshot(state,waiter).companyName,'');
 assert.equal(state.bills[0].items.length,1);
});

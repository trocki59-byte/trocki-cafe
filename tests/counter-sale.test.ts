import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {detailedStaffReport} from '../src/domain/staff-reports.ts';
import {businessDate, productSalesForDate} from '../src/domain/product-sales.ts';

test('cashier completes an atomic no-table sale with inventory, receipt and attribution',async()=>{
 const db=new PGlite();
 const v=async(sql:string,args:unknown[]=[])=> (await db.query<{v:any}>(sql,args)).rows[0]?.v;
 const load=async(path:string)=>db.exec(await readFile(new URL('../backend/'+path,import.meta.url),'utf8'));
 try{
  await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;");
  await load('setup.sql');
  for(const name of ['company_preview','staff_report_detail','business_staff_profiles','business_staff_delete','counter_sale'])await load('migrations/20261218_'+name+'.sql');
  for(const key of ['a','b']){
   await v("insert into private.cafe2_licenses values(private.cafe2_hash($1),now()+interval '1 hour',null)",[key.repeat(64)]);
  }
  await db.exec('set role anon');
  const setup=(k:string,name:string)=>v("select public.cafe2_setup($1,$2::jsonb,'Yönetici','[{\"name\":\"Test Kasiyer\",\"role\":\"cashier\"},{\"name\":\"Test Garson\",\"role\":\"waiter\"}]') v",[k.repeat(64),JSON.stringify({name,address:'Test adresi'})]);
  const A=await setup('a','Kafe A'),B=await setup('b','Kafe B');
  const get=(t:string)=>v('select public.cafe2_snapshot($1) v',[t]);
  const act=(t:string,a:unknown)=>v('select public.cafe2_action($1,$2::jsonb,$3) v',[t,JSON.stringify(a),crypto.randomUUID()]);
  const getDevice=async(role:string)=>v('select public.cafe2_join(public.cafe2_invite($1,$2)) v',[A,(await get(A)).members.find((m:any)=>m.role===role).id]);
  const C=await getDevice('cashier'),W=await getDevice('waiter');
  await act(A,{type:'save_product',product:{id:'cay',name:'Çay',category:'Çaylar',price:3000,active:true,icon:'tea'}});
  await act(A,{type:'set_stock',productId:'cay',quantity:8,expected:null});
  const order=[{productId:'cay',qty:2}];
  await act(W,{type:'add_order',table:1,items:order});
  const sale={type:'counter_sale',items:order,method:'card',expectedTotal:6000};
  const req=crypto.randomUUID();
  const sell=(t:string,a:unknown,id=crypto.randomUUID())=>v('select public.cafe2_counter_sale($1,$2::jsonb,$3) v',[t,JSON.stringify(a),id]);
  await assert.rejects(()=>sell(W,sale),/Kasiyer/);
  await assert.rejects(()=>sell(B,sale),/Ürün/);
  await assert.rejects(()=>sell(C,{...sale,expectedTotal:1}),/Tutar/);
  await assert.rejects(()=>sell(C,{...sale,items:[...order,{productId:'cay',qty:5}],expectedTotal:21000}),/stok/i);
  assert.equal((await get(A)).products[0].stock,6);
  const first=await sell(C,sale,req),retry=await sell(C,sale,req);
  assert.deepEqual(retry,first);
  await assert.rejects(()=>sell(C,{...sale,method:'cash'},req),/kimliği/);
  assert.equal(first.products[0].stock,4);
  const bills=first.bills;
  assert.equal(bills.length,2);
  assert.ok(bills.some((b:any)=>b.table===1&&!b.closedAt));
  const counter=bills.find((b:any)=>b.table===null);
  assert.equal(counter.items[0].createdByName,'Test Kasiyer');
  assert.equal(counter.payments[0].createdByName,'Test Kasiyer');
  assert.equal(counter.payments[0].amount,6000);
  assert.equal(counter.payments[0].method,'card');
  assert.ok(counter.closedAt);
  const date=businessDate(counter.closedAt);
  assert.equal(productSalesForDate(bills,date)[0].qty,2);
  const details=detailedStaffReport(bills,date,first.staffNames);
  assert.equal(details.sales[0].amount,6000);
  assert.equal(details.cashiers[0].card,6000);
  assert.equal((await get(W)).bills.length,1);
  assert.equal((await get(B)).bills.length,0);
  const second=await sell(A,{...sale,method:'cash'});
  assert.notEqual(second.bills.at(-1).id,counter.id);
  assert.equal(second.bills.at(-1).payments[0].method,'cash');
 }finally{await db.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {applyAction,initialState,type Action} from '../src/domain/bill.ts';

const manager={id:'00000000-0000-0000-0000-000000000001',name:'Yönetici',role:'manager' as const};
const waiter={id:'00000000-0000-0000-0000-000000000002',name:'Garson',role:'waiter' as const};
const id='turk-kahvesi';
const set=(quantity:number|null,expected:number|null=null):Action=>({type:'set_stock',productId:id,quantity,expected});
const order=(qty:number):Action=>({type:'add_order',table:1,items:[{productId:id,qty}]});
const stock=(s:{products:any[]})=>s.products.find(p=>p.id===id)?.stock??null;
test('stok sayımı, sipariş, iptal, ödeme ve tekrar güvenliği (demo)',()=>{
 let s=initialState();
 assert.equal(stock(s),null);
 s=applyAction(s,set(5),manager,'set');assert.equal(stock(s),5);
 assert.throws(()=>applyAction(s,set(9,5),waiter,'unauthorized'),/yönetici/);
 assert.throws(()=>applyAction(s,set(-1,5),manager,'bad'),/stok/i);
 s=applyAction(s,order(2),waiter,'order');assert.equal(stock(s),3);
 s=applyAction(s,order(2),waiter,'order');assert.equal(stock(s),3);
 assert.throws(()=>applyAction(s,set(10,5),manager,'stale'),/değişti/);
 assert.throws(()=>applyAction(s,order(4),waiter,'oversell'),/stok/i);
 assert.throws(()=>applyAction(s,{type:'add_order',table:1,items:[{productId:id,qty:2},{productId:id,qty:2}]},waiter,'duplicate'),/stok/i);
 const bill=s.bills[0],item=bill.items[0];
 s=applyAction(s,{type:'change_item',billId:bill.id,itemId:item.id,delta:1},waiter,'plus');assert.equal(stock(s),2);
 s=applyAction(s,{type:'change_item',billId:bill.id,itemId:item.id,delta:-1},manager,'minus');assert.equal(stock(s),3);
 const {stock:ignored,...p}=s.products.find(p=>p.id===id)!;
 s=applyAction(s,{type:'save_product',product:{...p,price:13000}},manager,'old-client');assert.equal(stock(s),3);
 s=applyAction(s,{type:'pay',billId:bill.id,amount:24000,method:'cash'},manager,'pay');assert.equal(stock(s),3);
 s=applyAction(s,set(0,3),manager,'out');assert.throws(()=>applyAction(s,order(1),waiter,'empty'),/stok/i);
 s=applyAction(s,set(null,0),manager,'untrack');s=applyAction(s,order(1),waiter,'untracked');assert.equal(stock(s),null);
});

test('Postgres: stok sayımı ve işlemler aynı kilitte güvenli; eski veriler korunur',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;insert into auth.users values('${manager.id}'),('${waiter.id}');`);
  await db.exec(await readFile(new URL('../backend/setup.sql',import.meta.url),'utf8'));
  await db.query('insert into private.staff values ($1,$2,$3),($4,$5,$6)',[manager.id,manager.name,manager.role,waiter.id,waiter.name,waiter.role]);
  async function user(id:string){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
  async function rpc(a:Action,request=crypto.randomUUID()){return (await db.query<{v:any}>('select public.cafe_action($1::jsonb,$2::uuid) v',[JSON.stringify(a),request])).rows[0].v;}
  async function snapshot(){return (await db.query<{v:any}>('select public.cafe_snapshot() v')).rows[0].v;}
  // Restore the previous production mutation to simulate a live pre-stock project.
  await db.exec(await readFile(new URL('../backend/migrations/20261202_company_name.sql',import.meta.url),'utf8'));
  await user(manager.id);
  let v=await rpc({type:'add_order',table:2,items:[{productId:'cay',qty:1}]});
  const before=v.bills;
  const migration=await readFile(new URL('../backend/migrations/20261214_product_stock.sql',import.meta.url),'utf8');
  await db.exec('reset role');await db.exec(migration);await user(manager.id);
  assert.deepEqual(await snapshot(),v);
  v=await rpc(set(5));assert.equal(stock(v),5);
  assert.deepEqual(v.bills,before);
  await user(waiter.id);
  await assert.rejects(()=>rpc(set(8,5)),/yönetici/);
  const req=crypto.randomUUID();
  v=await rpc(order(2),req);assert.equal(stock(v),3);
  v=await rpc(order(2),req);assert.equal(stock(v),3);
  await assert.rejects(()=>rpc(order(4)),/stok/i);
  await assert.rejects(()=>rpc({type:'add_order',table:3,items:[{productId:id,qty:2},{productId:id,qty:2}]}),/stok/i);
  assert.equal(stock(await snapshot()),3);
  const bill=v.bills.find((b:any)=>b.table===1),item=bill.items[0];
  v=await rpc({type:'change_item',billId:bill.id,itemId:item.id,delta:1});assert.equal(stock(v),2);
  await user(manager.id);
  v=await rpc({type:'change_item',billId:bill.id,itemId:item.id,delta:-1});assert.equal(stock(v),3);
  await assert.rejects(()=>rpc(set(9,5)),/değişti/);
  await assert.rejects(()=>rpc(set(-1,3)),/stok/i);
  await assert.rejects(()=>rpc(set(1.5,3)),/stok/i);
  const {stock:ignored,...p}=v.products.find((p:any)=>p.id===id);
  v=await rpc({type:'save_product',product:{...p,price:13000}});assert.equal(stock(v),3);
  v=await rpc({type:'pay',billId:bill.id,amount:24000,method:'cash'});assert.equal(stock(v),3);
  await db.exec('reset role');
  await db.exec(migration);await db.exec(migration);
  await user(manager.id);assert.deepEqual(await snapshot(),v);
  v=await rpc(set(0,3));await assert.rejects(()=>rpc(order(1)),/stok/i);
  v=await rpc(set(null,0));v=await rpc(order(1));assert.equal(stock(v),null);
  await db.exec('reset role; set role anon');await assert.rejects(()=>db.query('select public.cafe_snapshot()'),/permission denied/);
 }finally{await db.close();}
});

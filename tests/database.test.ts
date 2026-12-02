import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const manager='00000000-0000-0000-0000-000000000001';
const waiter='00000000-0000-0000-0000-000000000002';
const outsider='00000000-0000-0000-0000-000000000003';
test('Postgres: gerçek yetkiler, işlemler ve ödeme bütünlüğü',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; insert into auth.users values ('${manager}'),('${waiter}'),('${outsider}');`);
 await db.exec(await readFile(new URL('../backend/setup.sql',import.meta.url),'utf8'));
 await db.query('insert into private.staff(id,name,role) values ($1,$2,$3),($4,$5,$6)',[manager,'Yönetici','manager',waiter,'Garson','waiter']);
 async function user(id:string){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
 async function rpc(a:unknown,id=crypto.randomUUID()){const r=await db.query<{result:any}>('select public.cafe_action($1::jsonb,$2::uuid) result',[JSON.stringify(a),id]);return r.rows[0].result;}
 await user(outsider); await assert.rejects(()=>db.query('select public.cafe_snapshot()'),/Personel/);
 await user(waiter); await assert.rejects(()=>db.query('select * from private.cafe_state'),/permission denied/);
 let v=await rpc({type:'add_order',table:1,items:[{productId:'turk-kahvesi',qty:2,note:'Az şekerli'}]}); const bill=v.bills[0];assert.equal(bill.items[0].price,12000);
 await assert.rejects(()=>rpc({type:'pay',billId:bill.id,amount:100,method:'cash'}),/yetki/);
 await assert.rejects(()=>rpc({type:'save_product',product:v.products[0]}),/yönetici/);
 await user(manager);
 for(const amount of [0,-1,24001,1.2]) await assert.rejects(()=>rpc({type:'pay',billId:bill.id,amount,method:'cash'}));
 const request=crypto.randomUUID();const pay={type:'pay',billId:bill.id,amount:10000,method:'cash'};
 v=await rpc(pay,request);v=await rpc(pay,request);assert.equal(v.bills[0].payments.length,1);
 await assert.rejects(()=>rpc({...pay,amount:200},request),/kimliği/);
 await assert.rejects(()=>rpc({type:'change_item',billId:bill.id,itemId:bill.items[0].id,qty:0}),/Tahsil/);
 v=await rpc({type:'save_product',product:{...v.products.find((p:any)=>p.id==='turk-kahvesi'),price:15000}});assert.equal(v.bills[0].items[0].price,12000);
 await rpc({type:'add_order',table:1,items:[{productId:'cay',qty:1,note:''}]});
 v=await rpc({type:'pay',billId:bill.id,amount:18000,method:'card'}); assert.ok(v.bills[0].closedAt);
 await assert.rejects(()=>rpc({type:'change_item',billId:bill.id,itemId:bill.items[0].id,qty:1}),/kapanmış/);
 await assert.rejects(()=>rpc({type:'set_member',member:{id:manager,name:'Yönetici',role:'waiter'}}),/Son yönetici/);
 await rpc({type:'add_order',table:12,items:[{productId:'cay',qty:1}]});await assert.rejects(()=>rpc({type:'set_tables',count:11}),/Dolu/);
 await user(waiter);const r=await db.query<{v:any}>('select public.cafe_snapshot() v');assert.equal(r.rows[0].v.bills.length,1);assert.equal(r.rows[0].v.members.length,0);

 await user(manager);
 let extra=await rpc({type:'save_product',product:{id:'expensive',name:'Özel Ürün',category:'Kahveler',price:10000000,active:true,icon:'coffee'}});
 await assert.rejects(()=>rpc({type:'save_product',product:{id:'bad\" onclick=\"x',name:'Test',category:'Kahveler',price:100,active:true,icon:'coffee'}}));
 extra=await rpc({type:'add_order',table:2,items:[{productId:'expensive',qty:99},{productId:'expensive',qty:99},{productId:'expensive',qty:99}]});
 const large=extra.bills.find((b:any)=>b.table===2&&!b.closedAt);
 extra=await rpc({type:'pay',billId:large.id,amount:2970000000,method:'card'});assert.ok(extra.bills.find((b:any)=>b.id===large.id).closedAt);
 extra=await rpc({type:'add_order',table:3,items:[{productId:'cay',qty:1}]});const concurrent=extra.bills.find((b:any)=>b.table===3&&!b.closedAt);const itemId=concurrent.items[0].id;
 await rpc({type:'change_item',billId:concurrent.id,itemId,delta:1});
 extra=await rpc({type:'change_item',billId:concurrent.id,itemId,delta:1});assert.equal(extra.bills.find((b:any)=>b.id===concurrent.id).items[0].qty,3);
 // Apply the compatible upgrade with orders already present; it must preserve them.
 await db.exec('reset role');
 const migration=await readFile(new URL('../backend/migrations/20261202_company_name.sql',import.meta.url),'utf8');
 const fresh=await readFile(new URL('../backend/setup.sql',import.meta.url),'utf8');
 assert.ok(fresh.includes(migration.split('\n').slice(1).join('\n').trim().replace('create or replace function','create function')));
 await db.exec(migration);
 await user(waiter);
 await assert.rejects(()=>rpc({type:'set_company_name',name:'Başka Kafe'}),/yönetici/);
 await user(manager);
 await assert.rejects(()=>rpc({type:'set_company_name',name:1234}),/geçersiz/);
 await assert.rejects(()=>rpc({type:'set_company_name',name:'x'.repeat(101)}),/100/);
 await assert.rejects(()=>rpc({type:'set_company_name',name:'X\nY'}),/geçersiz/);
 const renamed=await rpc({type:'set_company_name',name:'  Çınar & Ortakları Ltd. Şti.  '});
 assert.equal(renamed.companyName,'Çınar & Ortakları Ltd. Şti.');
 assert.deepEqual(renamed.bills,extra.bills);
 await user(waiter);
 const w=await db.query<{v:any}>('select public.cafe_snapshot() v');
 assert.equal(w.rows[0].v.companyName,renamed.companyName);
 await user(manager);
 const cleared=await rpc({type:'set_company_name',name:''});
 assert.equal(cleared.companyName,'');
 await db.exec('reset role; set role anon'); await assert.rejects(()=>db.query('select public.cafe_snapshot()'),/permission denied/);
 }finally{await db.close();}
});

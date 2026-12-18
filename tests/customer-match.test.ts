import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('registered guest matches name, phone and tenant after counter accepts', async()=>{
 const db=new PGlite();
 const q=async(sql:string,args:unknown[]=[])=> (await db.query<{v:any}>(sql,args)).rows[0]?.v;
 const migration=async(n:string)=>db.exec(await readFile(new URL('../backend/migrations/20261218_'+n+'.sql',import.meta.url),'utf8'));
 try{
  await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;");
  await db.exec(await readFile(new URL('../backend/setup.sql',import.meta.url),'utf8'));
  for(const n of ['company_preview','staff_report_detail','business_staff_profiles','business_staff_delete','guest_orders','counter_sale','offline_register','customer_match'])await migration(n);
  for(const c of ['a','b'])await q("insert into private.cafe2_licenses values(private.cafe2_hash($1),now()+interval '1 hour',null)",[c.repeat(64)]);
  await db.exec('set role anon');
  const setup=(c:string,name:string)=>q("select public.cafe2_setup($1,$2::jsonb,'Test Yönetici','[{\"name\":\"Test Kasiyer\",\"role\":\"cashier\"},{\"name\":\"Test Garson\",\"role\":\"waiter\"}]') v",[c.repeat(64),JSON.stringify({name,address:'Gizli adres'})]);
  const A=await setup('a','Kafe A'),B=await setup('b','Kafe B');
  const snap=(t:string)=>q('select public.cafe2_snapshot($1) v',[t]);
  const user=async(role:string)=>q('select public.cafe2_join(public.cafe2_invite($1,$2)) v',[A,(await snap(A)).members.find((p:any)=>p.role===role).id]);
  const cashier=await user('cashier'), waiter=await user('waiter');
  const act=(token:string,a:unknown)=>q('select public.cafe2_action($1,$2::jsonb,$3) v',[token,JSON.stringify(a),crypto.randomUUID()]);
  await act(A,{type:'save_product',product:{id:'cay',name:'Çay',price:4000,category:'Çaylar',active:true,icon:'tea'}});
  await act(A,{type:'set_stock',productId:'cay',quantity:3,expected:null});
  const qr=(t:string,n:number,rotate=false)=>q('select public.cafe2_guest_qr($1,$2,$3) v',[t,n,rotate]);


  const key=await qr(A,3);
  const request=async(id:string, first='Ada',last='Deniz',phone='05321112233')=>q('select public.cafe2_guest_submit_member($1,$2,$3::jsonb,4000,$4,$5,$6) v',[key,id,JSON.stringify([{productId:'cay',qty:1}]),first,last,phone]);
  const list=async(t:string)=>q('select public.cafe2_guest_queue($1) v',[t]);
  const one=crypto.randomUUID();
  assert.equal(await request(one),'waiting');
  assert.equal(await request(one),'waiting');
  await assert.rejects(()=>request(one,'Başkası'),/değiştirilemez/);
  const pendingA=await list(cashier);
  assert.equal(pendingA[0].customerMatch,'new');
  assert.doesNotMatch(JSON.stringify(pendingA),/Ada|Deniz|0532|fingerprint/);
  await assert.rejects(()=>list(waiter),/Kasa/);
  const status=await q('select public.cafe2_guest_status($1,$2) v',[key,one]);
  assert.equal(status,'waiting');
  await q('select public.cafe2_guest_decide($1,$2,true) v',[cashier,one]);
  const two=crypto.randomUUID();assert.equal(await request(two,' ada ','DENİZ','+90 532 111 22 33'),'waiting');
  assert.equal((await list(cashier)).find((o:any)=>o.id===two).customerMatch,'registered');
  const three=crypto.randomUUID();assert.equal(await request(three,'Ada','Kaya','05321112233'),'waiting');
  assert.equal((await list(cashier)).find((o:any)=>o.id===three).customerMatch,'new');
  assert.deepEqual(await list(B),[]);
 }finally{await db.close();}
});

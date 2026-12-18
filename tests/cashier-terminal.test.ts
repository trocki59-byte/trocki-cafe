import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('shared register binds only active cashiers of the same business, and cannot become a manager device',async()=>{
 const db=new PGlite();
 const q=async(s:string,p:unknown[]=[])=> (await db.query<{v:any}>(s,p)).rows[0]?.v;
 const load=async(p:string)=>db.exec(await readFile(new URL('../backend/'+p,import.meta.url),'utf8'));
 try{
  await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;");
  await load('setup.sql');
  for(const m of ['company_preview','staff_report_detail','business_staff_profiles','business_staff_delete','cashier_terminal'])await load('migrations/20261218_'+m+'.sql');
  for(const k of ['a','b'])await q('insert into private.cafe2_licenses values (private.cafe2_hash($1), now()+interval \'1 hour\',null)',[k.repeat(64)]);
  await db.exec('set role anon');
  const setup=(k:string)=>q("select public.cafe2_setup($1,'{\"name\":\"Kafe\",\"address\":\"Test adres\"}','Yönetici','[{\"name\":\"Birinci Kasiyer\",\"role\":\"cashier\"},{\"name\":\"İkinci Kasiyer\",\"role\":\"cashier\"},{\"name\":\"Test Garson\",\"role\":\"waiter\"}]') v",[k.repeat(64)]);
  const A=await setup('a'),B=await setup('b');
  const get=(t:string)=>q('select public.cafe2_snapshot($1) v',[t]);
  const invite=(t:string,id:string)=>q('select public.cafe2_invite($1,$2) v',[t,id]);
  const join=(k:string,t:string|null=null)=>q('select public.cafe2_join_cashier_terminal($1,$2) v',[k,t]);
  const person=(await get(A)).members;
  const [first,second]=person.filter((p:any)=>p.role==='cashier');
  const waiter=person.find((p:any)=>p.role==='waiter'), manager=person.find((p:any)=>p.role==='manager');
  await assert.rejects(()=>invite(A,'00000000-0000-0000-0000-000000000000'),/bulunamadı/);
  await assert.rejects(async()=>join(await invite(A,waiter.id)),/kasiyer/i);
  await assert.rejects(async()=>join(await invite(A,manager.id)),/kasiyer/i);
  const key=await invite(A,first.id), C=await join(key);
  await assert.rejects(()=>join(key),/kod/i);
  await assert.rejects(async()=>join(await invite(B,(await get(B)).members.find((p:any)=>p.role==='cashier').id),C),/işletme/i);
  const D=await join(await invite(A,second.id),C);
  assert.equal((await get(C)).staff.id,first.id);
  assert.equal((await get(D)).staff.id,second.id);
  const act=(t:string,a:unknown)=>q('select public.cafe2_action($1,$2::jsonb,$3) v',[t,JSON.stringify(a),crypto.randomUUID()]);
  await act(A,{type:'set_member',member:{...first,role:'manager'}});
  await assert.rejects(()=>get(C),/bağlantısı yok/);
  assert.equal((await get(D)).staff.role,'cashier');
  assert.equal((await get(A)).staff.role,'manager');
 }finally{await db.close();}
});

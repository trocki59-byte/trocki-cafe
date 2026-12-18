import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const jpeg=(await readFile(new URL('./company-preview.test.ts',import.meta.url),'utf8')).match(/photo:'(data:image\/jpeg;base64,[^']+)'/)![1];
test('company logo can be set during setup and changed only by that company manager',async()=>{
 const db=new PGlite();
 const v=async(sql:string,args:unknown[]=[])=> (await db.query<{v:any}>(sql,args)).rows[0]?.v;
 try{
  await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;");
  await db.exec(await readFile(new URL('../backend/setup.sql',import.meta.url),'utf8'));
  for(const name of ['company_preview','business_staff_profiles','business_staff_delete','company_logo']){
   await db.exec(await readFile(new URL('../backend/migrations/20261218_'+name+'.sql',import.meta.url),'utf8'));
  }
  for(const key of ['a','b'])await v("insert into private.cafe2_licenses values(private.cafe2_hash($1),now()+interval '1 hour',null)",[key.repeat(64)]);
  await db.exec('set role anon');
  const setup=(k:string,name:string,logo:string)=>v("select public.cafe2_setup_with_logo($1,$2::jsonb,'Yönetici','[{\"name\":\"Test Garson\",\"role\":\"waiter\"}]',$3) v",[k.repeat(64),JSON.stringify({name,address:'Test adresi'}),logo]);
  const logo=(t:string)=>v('select public.cafe2_company_logo($1) v',[t]);
  const get=(t:string)=>v('select public.cafe2_snapshot($1) v',[t]);
  const update=(t:string,photo:string,id=crypto.randomUUID(),name='Kafe A')=>v('select public.cafe2_update_company_logo($1,$2::jsonb,$3) v',[t,JSON.stringify({type:'set_company_details',info:{name,address:'Test adresi'},logo:photo}),id]);
  await assert.rejects(()=>setup('a','Kafe A','data:image/svg+xml;base64,QQ=='),/Amblem/);
  const A=await setup('a','Kafe A',jpeg),B=await setup('b','Kafe B','');
  const snap=await get(A);
  assert.equal(await logo(A),jpeg);
  assert.equal(await logo(B),'');
  assert.match(snap.companyLogoVersion,/^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(snap),/base64/);
  const member=snap.members.find((m:any)=>m.role==='waiter');
  const W=await v('select public.cafe2_join(public.cafe2_invite($1,$2)) v',[A,member.id]);
  assert.equal(await logo(W),jpeg);
  await assert.rejects(()=>update(W,''),/Yönetici/);
  await assert.rejects(()=>v('select * from private.cafe2_company_logos'),/permission denied/);
  const once=crypto.randomUUID();
  const removed=await update(A,'',once);
  assert.equal(removed.companyLogoVersion,'none');
  assert.equal(await logo(W),'');
  await update(A,jpeg,crypto.randomUUID(),'Kafe A Yeni');
  assert.equal((await get(A)).companyName,'Kafe A Yeni');
  assert.equal(await logo(A),jpeg);
  await update(A,'',once);
  assert.equal(await logo(A),jpeg,'retry of older request must not clear a newer image');
  await assert.rejects(()=>update(A,jpeg,once),/kimliği/);
  assert.equal((await get(B)).companyName,'Kafe B');
  assert.equal(await logo(B),'');
 }finally{await db.close();}
});

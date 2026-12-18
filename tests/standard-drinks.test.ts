import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('new businesses get the full menu automatically, while loading it twice preserves custom prices and stock',async()=>{
 const db=new PGlite();
 const run=async(sql:string,args:unknown[]=[])=> (await db.query<{v:any}>(sql,args)).rows[0]?.v;
 const load=async(file:string)=>db.exec(await readFile(new URL('../backend/'+file,import.meta.url),'utf8'));
 try{
  await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;");
  await load('setup.sql');
  for(const migration of ['company_preview','company_seed_menu','business_staff_profiles','business_staff_delete','company_logo'])
   await load('migrations/20261218_'+migration+'.sql');
  for(const code of ['a','b','c'])await run("insert into private.cafe2_licenses values(private.cafe2_hash($1),now()+interval '1 hour',null)",[code.repeat(64)]);
  await db.exec('set role anon');
  const setup=(code:string)=>run("select public.cafe2_setup($1,'{\"name\":\"Kafe\",\"address\":\"Test adres\"}','Yönetici','[]') v",[code.repeat(64)]);
  const snap=(token:string)=>run('select public.cafe2_snapshot($1) v',[token]);
  const seed=(token:string)=>run('select public.cafe2_seed_menu($1) v',[token]);
  const act=(token:string,a:unknown)=>run('select public.cafe2_action($1,$2::jsonb,$3) v',[token,JSON.stringify(a),crypto.randomUUID()]);
  const existing=await setup('a');
  await act(existing,{type:'save_product',product:{id:'kola',name:'Özel Kola',price:12345,category:'Su ve İçecekler',active:true,icon:'drink'}});
  await act(existing,{type:'set_stock',productId:'kola',quantity:6,expected:null});
  await db.exec('reset role');
  await load('migrations/20261218_standard_menu_drinks.sql');
  await db.exec('set role anon');
  assert.equal((await snap(existing)).products.length,1,'deployment does not modify existing businesses');
  const fresh=await setup('b'), freshWithLogo=await run("select public.cafe2_setup_with_logo($1,'{\"name\":\"Logolu Kafe\",\"address\":\"Test adres\"}','Yönetici','[]','') v",['c'.repeat(64)]);
  const menu=(await snap(fresh)).products;
  assert.equal(menu.length,137);
  assert.equal(new Set(menu.map((p:any)=>p.id)).size,menu.length);
  assert.equal(menu.filter((p:any)=>p.name.includes('(Kutu)')).length,24);
  assert.equal(menu.filter((p:any)=>p.name.includes('Maden Suyu (Şişe)')).length,8);
  assert.equal(menu.filter((p:any)=>p.name.includes('(Karton) 200 ml')).length,4);
  assert.ok(menu.some((p:any)=>p.id==='sprite-kutu'));
  assert.ok(menu.some((p:any)=>p.id==='cay-bardak'));
  assert.equal(menu.some((p:any)=>p.stock!=null),false);
  assert.deepEqual((await snap(freshWithLogo)).products,menu);
  assert.deepEqual((await seed(fresh)).products,menu);
  const merged=(await seed(existing)).products;
  assert.equal(merged.length,137);
  assert.equal(merged.find((p:any)=>p.id==='kola').price,12345);
  assert.equal(merged.find((p:any)=>p.id==='kola').stock,6);
  assert.equal(merged.find((p:any)=>p.id==='kola').name,'Özel Kola');
  assert.deepEqual((await seed(existing)).products,merged);
 }finally{await db.close();}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('member reward accrues only from paid QR lines and one device proof reserves one exact discount', async()=>{
 const db=new PGlite();
 const q=async(sql:string,args:unknown[]=[])=> (await db.query<{v:any}>(sql,args)).rows[0]?.v;
 const migration=async(n:string)=>db.exec(await readFile(new URL('../backend/migrations/20261218_'+n+'.sql',import.meta.url),'utf8'));
 try{
  await db.exec("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;");
  await db.exec(await readFile(new URL('../backend/setup.sql',import.meta.url),'utf8'));
  for(const n of ['company_preview','staff_report_detail','business_staff_profiles','business_staff_delete','guest_orders','counter_sale','offline_register','customer_match','customer_rewards'])await migration(n);
  for(const c of ['a','b'])await q("insert into private.cafe2_licenses values(private.cafe2_hash($1),now()+interval '1 hour',null)",[c.repeat(64)]);
  await db.exec('set role anon');
  const setup=(c:string,name:string)=>q("select public.cafe2_setup($1,$2::jsonb,'Test Yönetici','[{\"name\":\"Test Kasiyer\",\"role\":\"cashier\"},{\"name\":\"Test Garson\",\"role\":\"waiter\"}]') v",[c.repeat(64),JSON.stringify({name,address:'Gizli adres'})]);
  const A=await setup('a','Kafe A'),B=await setup('b','Kafe B');
  const snap=(t:string)=>q('select public.cafe2_snapshot($1) v',[t]);
  const user=async(role:string)=>q('select public.cafe2_join(public.cafe2_invite($1,$2)) v',[A,(await snap(A)).members.find((p:any)=>p.role===role).id]);
  const cashier=await user('cashier'), waiter=await user('waiter');
  const act=(token:string,a:unknown)=>q('select public.cafe2_action($1,$2::jsonb,$3) v',[token,JSON.stringify(a),crypto.randomUUID()]);
  await act(A,{type:'save_product',product:{id:'cay',name:'Çay',price:4000,category:'Çaylar',active:true,icon:'tea'}});
  await act(A,{type:'set_stock',productId:'cay',quantity:30,expected:null});
  const qr=(t:string,n:number,rotate=false)=>q('select public.cafe2_guest_qr($1,$2,$3) v',[t,n,rotate]);



  const key=await qr(A,3),keyB=await qr(B,3);
  const campaign=(t:string,p:number)=>q('select public.cafe2_member_campaign($1,$2,$3,$4) v',[t,p,'cay',5]);
  const status=(t:string,proof:string)=>q('select public.cafe2_guest_campaign_status($1,$2::uuid[]) v',[t,[proof]]);
  const one=crypto.randomUUID();
  const items=JSON.stringify([{productId:'cay',qty:5}]);
  const saveMember=(id:string)=>q('select public.cafe2_guest_submit_member($1,$2,$3::jsonb,20000,$4,$5,$6) v',[key,id,items,'Ada','Deniz','05321112233']);
  const decide=(id:string,t=''+cashier,accept=true)=>q('select public.cafe2_guest_decide($1,$2,$3) v',[t,id,accept]);
  assert.equal((await q('select public.cafe2_member_campaign($1) v',[B])).percent,0);
  await assert.rejects(()=>campaign(cashier,5),/Yönetici/);
  assert.equal((await campaign(A,5)).percent,5);
  await saveMember(one); await decide(one);
  assert.equal((await status(key,one)).points,0);
  assert.equal(await status(keyB,one),null);
  const open=(await snap(A)).bills[0];
  await act(cashier,{type:'pay',billId:open.id,amount:20000,method:'cash'});
  assert.equal((await status(key,one)).rewards,1);
  const discounted=(id:string,proof=one,total=3800)=>q('select public.cafe2_guest_submit_discounted($1,$2,$3::jsonb,4000,$4,$5,$6,5,$7,$8) v',[key,id,JSON.stringify([{productId:'cay',qty:1}]),'Ada','Deniz','05321112233',total,proof]);
  await assert.rejects(()=>discounted(crypto.randomUUID(),crypto.randomUUID()),/indirim hakkı/);
  await assert.rejects(()=>discounted(crypto.randomUUID(),one,1),/toplam/);
  const old=crypto.randomUUID(),r=crypto.randomUUID();
  await discounted(old);await assert.rejects(()=>discounted(r),/indirim hakkı/);
  await decide(old,cashier,false);assert.equal((await status(key,one)).rewards,1);
  assert.equal(await discounted(r),'waiting'); assert.equal(await discounted(r),'waiting');
  assert.equal((await status(key,one)).rewards,0);
  const queued=(await q('select public.cafe2_guest_queue($1) v',[cashier])).find((o:any)=>o.id===r);
  assert.equal(queued.discountedTotal,3800);
  await decide(r);await decide(r);
  const bills=(await snap(A)).bills;
  assert.equal(bills[0].items[0].price,4000);
  assert.equal(bills[1].items.length,1);
  assert.equal(bills[1].items[0].price,3800);
  assert.equal(bills[1].items[0].originalPrice,4000);
  assert.equal((await status(key,one)).rewards,0);
  await act(cashier,{type:'change_item',billId:bills[1].id,itemId:bills[1].items[0].id,qty:0});

  assert.equal((await status(key,one)).rewards,1);
  await q('select public.cafe2_member_campaign($1,100,$2,1,$2) v',[A,'cay']);
  assert.equal((await status(key,one)).points,0);
  const anotherTable=await qr(A,4);
  const newMember=async(n:number)=>{
   const id=crypto.randomUUID();
   await q('select public.cafe2_guest_submit_member($1,$2,$3::jsonb,$4,$5,$6,$7) v',[anotherTable,id,JSON.stringify([{productId:'cay',qty:n}]),4000*n,'Ada','Deniz','05321112233']);
   await decide(id);return id;
  };
  const purchase=await newMember(2);
  let bill=(await snap(A)).bills.find((b:any)=>!b.closedAt);
  await act(cashier,{type:'pay',billId:bill.id,amount:8000,method:'cash'});
  assert.equal((await status(key,purchase)).rewards,2);
  const free=async(n:number)=>{
   const id=crypto.randomUUID();
   await q('select public.cafe2_guest_submit_discounted($1,$2,$3::jsonb,$4,$5,$6,$7,100,$8,$9) v',[anotherTable,id,JSON.stringify([{productId:'cay',qty:n}]),4000*n,'Ada','Deniz','05321112233',4000*(n-1),purchase]);
   await decide(id);return id;
  };
  await free(1);
  let latest=(await snap(A)).bills.at(-1);
  assert.ok(latest.closedAt);
  assert.equal(latest.items[0].price,0);
  assert.equal(latest.payments.length,0);
  assert.equal((await status(key,purchase)).rewards,1);
  await free(2);
  latest=(await snap(A)).bills.at(-1);
  assert.deepEqual(latest.items.map((i:any)=>[i.qty,i.price]),[[1,4000],[1,0]]);
  await assert.rejects(()=>act(cashier,{type:'change_item',billId:latest.id,itemId:latest.items[1].id,delta:1}),/tek adettir/);
  assert.equal((await status(key,purchase)).rewards,0);
 }finally{await db.close();}
});

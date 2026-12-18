import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanGuestProfile,rememberGuestOrder} from '../src/data/guest-profile.ts';
test('ad, soyad ve telefonla SMS göndermeden yerel profil oluşturur',()=>{
 assert.deepEqual(cleanGuestProfile('Ada','Deniz','0532 111 22 33'),{first:'Ada',last:'Deniz',phone:'05321112233'});
 assert.throws(()=>cleanGuestProfile('','Deniz','05321112233'));
 assert.throws(()=>cleanGuestProfile('Ada','Deniz','123'));
});
test('geçmiş aynı siparişi tekrar eklemez ve son 30 siparişi tutar',()=>{
 let h:Parameters<typeof rememberGuestOrder>[0]=[];
 for(let i=0;i<35;i++)h=rememberGuestOrder(h,{id:String(i),place:'Test',table:2,date:50+i,total:4000,status:'waiting'});
 const newest=h[0];
 h=rememberGuestOrder(h,{...newest,status:'accepted'});
 assert.equal(h.length,30);assert.equal(h[0].status,'accepted');
 assert.equal(h.filter(x=>x.id===newest.id).length,1);
});

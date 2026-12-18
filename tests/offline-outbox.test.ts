import test from 'node:test';
import assert from 'node:assert/strict';
import {OfflineOutbox} from '../src/data/offline-outbox.ts';
function fixture(){
 const m=new Map<string,string>();
 const storage={get length(){return m.size},key:(i:number)=>[...m.keys()][i]??null,getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)},removeItem:(k:string)=>m.delete(k)};
 return {storage, box:new OfflineOutbox(storage,'staff-a')};
}
const action={type:'counter_sale',method:'cash',expectedTotal:4000,items:[{productId:'cay',qty:1,note:''}]} as const;
test('only actual cash is accepted and unfinished record survives a reopen on the same account',()=>{
 const {storage,box}=fixture();
 assert.throws(()=>box.add({...action,method:'card'},'first','2026-12-18T14:00:00.000Z'),/nakit/i);
 box.add(action,'first','2026-12-18T14:00:00.000Z');
 assert.equal(new OfflineOutbox(storage,'staff-b').list().length,0);
 assert.equal(new OfflineOutbox(storage,'staff-a').list()[0].action.expectedTotal,4000);
});
test('an ambiguous failure preserves the exact ID and timestamp; only a later success clears it',async()=>{
 const {box}=fixture();
 box.add(action,'first','2026-12-18T14:00:00.000Z');
 const seen:string[]=[];
 const send=async(r:ReturnType<typeof box.list>[number])=>{seen.push(r.id+':'+r.at);if(seen.length===1)throw Error('offline');return true;};
 await assert.rejects(()=>box.flush(send),/offline/);
 assert.equal(box.list().length,1);
 await box.flush(send);
 assert.equal(seen[0],seen[1]);
 assert.equal(box.list().length,0);
});
test('known price conflict stays visible and prevents later records leaping ahead',async()=>{
 const {box}=fixture();
 box.add(action,'first','2026-12-18T14:00:00.000Z');
 box.add(action,'second','2026-12-18T14:10:00.000Z');
 await assert.rejects(()=>box.flush(async r=>{assert.equal(r.id,'first');throw Error('Tutar değişti');}),/Tutar değişti/);
 assert.deepEqual(box.list().map(r=>r.id),['first','second']);
});

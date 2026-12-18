import type {Action} from '../domain/bill.ts';
export type CashSale=Extract<Action,{type:'counter_sale'}>;
export type OfflineSale={id:string;action:CashSale;at:string};
type Store=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
export class OfflineOutbox{
 readonly prefix:string;
 private storage:Store;
 constructor(storage:Store,actor:string){this.storage=storage;this.prefix='trocki-cafe-offline-v1:'+encodeURIComponent(actor)+':';}
 list():OfflineSale[]{
  const records:OfflineSale[]=[];
  for(let i=0;i<this.storage.length;i++){
   const key=this.storage.key(i);
   if(!key?.startsWith(this.prefix))continue;
   const raw=this.storage.getItem(key);if(!raw)continue;
   const row=JSON.parse(raw) as OfflineSale;
   if(this.prefix+row.id!==key||row.action?.type!=='counter_sale'||row.action.method!=='cash'||!Number.isFinite(Date.parse(row.at)))throw Error('Kasadaki yerel kayıt okunamadı. Yöneticiye bildirin.');
   records.push(row);
  }
  return records.sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id));
 }
 add(action:Readonly<Omit<CashSale,'items'>>&{items:ReadonlyArray<Readonly<CashSale['items'][number]>>},id:string,at:string){
  if(action.type!=='counter_sale'||action.method!=='cash')throw Error('Bağlantı yokken yalnız nakit satış kaydedilebilir.');
  if(!Number.isFinite(Date.parse(at))||!action.items.length||action.expectedTotal<1)throw Error('Yerele kaydedilecek satış bilgileri geçersiz.');
  const key=this.prefix+id,value=JSON.stringify({action,id,at});
  const old=this.storage.getItem(key);
  if(old&&old!==value)throw Error('Bu satış kimliği zaten kullanıldı.');
  this.storage.setItem(key,value); // Throw if storage is unavailable: never acknowledge this as recorded.
 }
 async flush<T>(send:(row:OfflineSale)=>Promise<T>):Promise<T|undefined>{
  let latest:T|undefined;
  for(const row of this.list()){
   latest=await send(row);
   this.storage.removeItem(this.prefix+row.id);
  }
  return latest;
 }
}

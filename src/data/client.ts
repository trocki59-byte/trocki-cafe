import {mergeMenuProducts} from '../domain/catalog.ts';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { applyAction, initialState, snapshot, type Action, type State, type View, type Role } from '../domain/bill.ts';
import {resolveConnection,type Connection} from './connection.ts';
import {deployedConnection} from './deployment.ts';
export type {Connection} from './connection.ts';
export interface Pending {action:Action;id:string;userId:string}
const CONFIG='trocki-cafe-connection';const DEMO='trocki-cafe-demo-v1';
export const readConnection=():Connection|null=>resolveConnection(localStorage.getItem(CONFIG),import.meta.env.VITE_CAFE_DEMO_BUILD==='true'?null:import.meta.env.VITE_SUPABASE_URL&&import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?{url:import.meta.env.VITE_SUPABASE_URL,key:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}:deployedConnection);
export function saveConnection(c:Connection|null){if(c){const u=new URL(c.url);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Geçerli HTTPS proje adresini girin.');if(!c.key.startsWith('sb_publishable_')&&!c.key.startsWith('eyJ'))throw Error('Publishable veya anon anahtarını girin.');if(c.key.startsWith('eyJ')){try{const claims=JSON.parse(atob(c.key.split('.')[1].replaceAll('-','+').replaceAll('_','/')));if(claims.role!=='anon')throw Error();}catch{throw Error('Yalnızca publishable / anon anahtarı kullanılabilir.');}}localStorage.setItem(CONFIG,JSON.stringify({url:u.origin,key:c.key.trim()}));}else localStorage.setItem(CONFIG,JSON.stringify({mode:'demo'}));}
function demoSeed():State {let s=initialState();const who={id:'demo',name:'Demo Yönetici',role:'manager' as const}; for(const [table,items] of [[2,[{productId:'latte',qty:2,note:''}]], [3,[{productId:'turk-kahvesi',qty:2,note:'Az şekerli'},{productId:'cikolatali-pasta',qty:1,note:''}]], [7,[{productId:'cay',qty:3,note:''},{productId:'limonlu-kek',qty:1,note:''}]]] as const) s=applyAction(s,{type:'add_order',table,items:[...items]},who,crypto.randomUUID()); return s;}
export class CafeClient {
 supabase:SupabaseClient|null; demo:State; demoRole:Role='manager'; userId='demo';
 constructor(){const c=readConnection();this.supabase=c?createClient(c.url,c.key):null;try{this.demo=JSON.parse(localStorage.getItem(DEMO)||'null')||demoSeed();}catch{this.demo=demoSeed();}this.demo.products=mergeMenuProducts(this.demo.products);}
 get isDemo(){return !this.supabase;}
 get pendingKey(){return `trocki-cafe-pending:${readConnection()?.url||'demo'}:${this.userId}`;}
 get pending():Pending|null {try{return JSON.parse(sessionStorage.getItem(this.pendingKey)||'null');}catch{return null;}}
 async load():Promise<View|null> {
  if(!this.supabase)return snapshot(this.demo,{id:'demo',name:'Demo Kullanıcı',role:this.demoRole});
  const {data:session,error:authError}=await this.supabase.auth.getSession();if(authError)throw authError;
  if(!session.session)return null;this.userId=session.session.user.id;
  const {data,error}=await this.supabase.rpc('cafe_snapshot');if(error)throw Error(error.message);return data as View;
 }
 async redeemDeviceLogin(token:string){if(!this.supabase||readConnection()?.url!=='https://stpusxgkmfdgczjmzxgw.supabase.co')throw Error('Troçki Cafe ortak sistem bağlantısı gerekli.');const response=await fetch('https://stpusxgkmfdgczjmzxgw.supabase.co/functions/v1/cafe-device-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),cache:'no-store'});if(!response.ok)throw Error('Cihaz bağlantısı kullanılmış veya süresi dolmuş.');const {token_hash}=await response.json();if(typeof token_hash!=='string')throw Error('Cihaz girişi tamamlanamadı.');const {error}=await this.supabase.auth.verifyOtp({token_hash,type:'email'});if(error)throw Error('Cihaz girişi doğrulanamadı.');}
 async sendLoginLink(email:string){if(!this.supabase)throw Error('Önce bağlantı ayarlarını tamamlayın.');const {error}=await this.supabase.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:new URL('./',location.href).href}});if(error){if(error.code==='over_email_send_rate_limit'||error.status===429)throw Error('E-posta gönderim sınırına ulaşıldı. Lütfen daha sonra tekrar deneyin.');throw Error('Giriş bağlantısı gönderilemedi. E-posta adresinizi kontrol edip daha sonra tekrar deneyin.');}}
 async logout(){if(this.supabase){const {error}=await this.supabase.auth.signOut();if(error)throw error;}}
 async send(action:Action):Promise<View>{if(this.pending)throw Error('Önce bekleyen işlemi tekrar deneyin.');return this.perform({action,id:crypto.randomUUID(),userId:this.userId});}
 async retry():Promise<View>{const p=this.pending;if(!p||p.userId!==this.userId)throw Error('Bekleyen işlem bulunamadı.');return this.perform(p);}
 private async perform(p:Pending):Promise<View>{
  if(!this.supabase){const next=applyAction(this.demo,p.action,{id:'demo',name:'Demo',role:this.demoRole},p.id);localStorage.setItem(DEMO,JSON.stringify(next));this.demo=next;return (await this.load())!;}
  const pendingKey=this.pendingKey;
  sessionStorage.setItem(pendingKey,JSON.stringify(p));
  const {data,error}=await this.supabase.rpc('cafe_action',{p_action:p.action,p_request_id:p.id});
  if(error){if(['P0001','22P02','23503','22003'].includes(error.code))sessionStorage.removeItem(pendingKey);throw Error(error.code?error.message:'Bağlantı kesildi. İşlem sonucu belirsiz; aynı işlem kimliğiyle tekrar deneyin.');}
  sessionStorage.removeItem(pendingKey);return data as View;
 }
 resetDemo(){this.demo=demoSeed();localStorage.setItem(DEMO,JSON.stringify(this.demo));}
}

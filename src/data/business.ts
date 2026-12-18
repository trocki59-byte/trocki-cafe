import type {PickupOrder,PickupStep,PickupStatus} from './pickup.ts';
import {OfflineOutbox,type CashSale} from './offline-outbox.ts';
import type {GuestOrder,GuestOrderStatus} from './guest.ts';
import {CafeClient,type Pending} from './client.ts';
import {deployedConnection} from './deployment.ts';
import type {Action,View,StaffProfile} from '../domain/bill.ts';

export const companyMode=location.pathname.split('/').filter(Boolean).includes('isletme');
export type CompanyInfo={name:string;address:string;phone:string;email:string;taxOffice:string;taxNumber:string};
export type SetupStaff={name:string;role:'cashier'|'waiter'};
const sessionKey='trocki-cafe-company-device-v1';
const terminalKey='trocki-cafe-terminal-profiles-v1', terminalActiveKey='trocki-cafe-terminal-active-v1';
export const cashierTerminal=companyMode&&new URLSearchParams(location.search).get('kasa')==='1';
type RegisteredCashier={id:string;name:string;token:string};
function readTerminalProfiles():RegisteredCashier[]{
 try{const rows=JSON.parse(localStorage.getItem(terminalKey)||'[]');return Array.isArray(rows)?rows.filter(p=>p&&typeof p.id==='string'&&typeof p.name==='string'&&/^[a-f0-9]{64}$/.test(p.token)):[];}
 catch{return [];}
}
export class BusinessClient extends CafeClient {
 private terminalToken=readTerminalProfiles().find(p=>p.id===localStorage.getItem(terminalActiveKey))?.token||'';
 constructor(){super();this.supabase=null;}
 cashierProfiles(){return cashierTerminal?readTerminalProfiles().map(({id,name})=>({id,name})):[];}
 private forgetCashier(token:string){
  const profiles=readTerminalProfiles();
  if(profiles.find(p=>p.token===token)?.id===localStorage.getItem(terminalActiveKey))localStorage.removeItem(terminalActiveKey);
  localStorage.setItem(terminalKey,JSON.stringify(profiles.filter(p=>p.token!==token)));
  if(this.terminalToken===token)this.terminalToken='';
 }
 private activateCashier(token:string,state:View){
  if(state.staff.role!=='cashier')throw Error('Bu ekrana yalnızca kasiyer hesabı bağlanabilir.');
  const {name,id}=state.staff,profiles=readTerminalProfiles();
  localStorage.setItem(terminalKey,JSON.stringify([...profiles.filter(p=>p.id!==id),{id,name,token}]));
  localStorage.setItem(terminalActiveKey,id);
  this.terminalToken=token;this.userId=id;
  return state;
 }
 async switchCashier(id:string){
  if(!cashierTerminal||this.pending)throw Error('Önce bekleyen işlemi tamamlayın.');
  const entry=readTerminalProfiles().find(p=>p.id===id);
  if(!entry)throw Error('Kasiyer bu kasaya bağlı değil.');
  try{
   const state=await this.request<View>('cafe2_snapshot',{p_token:entry.token});
   if(state.staff.id!==id||state.staff.role!=='cashier'){this.forgetCashier(entry.token);throw Error('Kasiyer erişimi değişti. Yeni cihaz kodu alın.');}
   return this.activateCashier(entry.token,state);
  }catch(err){if((err as {code?:string}).code==='42501')this.forgetCashier(entry.token);throw err;}
 }
 get isDemo(){return false;}
 private get token(){return cashierTerminal?this.terminalToken:localStorage.getItem(sessionKey)||'';}
 get pendingKey(){return 'trocki-cafe-company-pending:'+this.userId;}
 private verifiedCashier:{actor:string;token:string;at:number}|null=null;
 private outbox(){return new OfflineOutbox(localStorage,this.userId);}
 offlineSales(){return this.token&&this.userId!=='demo'?this.outbox().list():[];}
 canRecordOffline(){const v=this.verifiedCashier;return !!v&&v.token===this.token&&v.actor===this.userId&&Date.now()-v.at<8*60*60*1000;}
 recordOffline(action:CashSale){if(!this.canRecordOffline()||this.pending)throw Error('Nakit satış için bağlı kasayı açın; bekleyen işlemi önce doğrulayın.');this.outbox().add(action,crypto.randomUUID(),new Date().toISOString());}
 syncOffline(){
  const token=this.token;
  if(!token||!this.canRecordOffline())return Promise.resolve(undefined);
  const box=this.outbox(), send=()=>box.flush(row=>this.request<View>('cafe2_offline_cash_sale',{p_token:token,a:row.action,request_id:row.id,p_recorded_at:row.at}));
  return navigator.locks?navigator.locks.request(box.prefix,send):send();
 }
 reportCashierAvailable(){return this.request<boolean>('cafe2_register_presence',{p_token:this.token});}

 private async request<T>(path:string,data:Record<string,unknown>):Promise<T>{
  const res=await fetch(deployedConnection.url+'/rest/v1/rpc/'+path,{
   method:'POST',headers:{apikey:deployedConnection.key,'Content-Type':'application/json'},
   body:JSON.stringify(data),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'
  });
  const content=await res.json();
  if(!res.ok){const error=new Error(typeof content.message==='string'?content.message:'İşlem tamamlanamadı.');throw Object.assign(error,{code:content.code});}
  return content as T;
 }
 async load():Promise<View|null>{
  const token=this.token;if(!token)return null;
  try{
   const state=await this.request<View>('cafe2_snapshot',{p_token:token});
   if(token!==this.token)throw Error('Oturum değişti.');
   if(cashierTerminal&&state.staff.role!=='cashier'){this.forgetCashier(token);return null;}
   this.userId=state.staff.id;
   this.verifiedCashier=state.staff.role==='waiter'?null:{actor:state.staff.id,token,at:Date.now()};
   if(cashierTerminal){
    const profiles=readTerminalProfiles(), entry=profiles.find(p=>p.token===token);
    if(entry&&entry.name!==state.staff.name){entry.name=state.staff.name;localStorage.setItem(terminalKey,JSON.stringify(profiles));}
   }
   return state;
  }catch(err){if((err as {code?:string}).code==='42501'){if(cashierTerminal)this.forgetCashier(token);else if(token===this.token)localStorage.removeItem(sessionKey);return null;}throw err;}
 }
 async create(code:string,info:CompanyInfo,name:string,staff:SetupStaff[],logo?:string){
  if(cashierTerminal)throw Error('Yeni işletmeyi yönetici ekranından kurun.');
  const token=await this.request<string>(logo?'cafe2_setup_with_logo':'cafe2_setup',{p_license:code,p_info:info,p_manager:name,p_staff:staff,...(logo?{p_logo:logo}:{})});
  localStorage.setItem(sessionKey,token);
 }
 async join(code:string){
  if(!cashierTerminal){const token=await this.request<string>('cafe2_join',{p_code:code});localStorage.setItem(sessionKey,token);return;}
  if(this.pending)throw Error('Önce bekleyen işlemi tamamlayın.');
  let anchor=this.terminalToken||readTerminalProfiles()[0]?.token||null;
  if(anchor&&!this.terminalToken){
   for(const entry of readTerminalProfiles()){
    try{const state=await this.request<View>('cafe2_snapshot',{p_token:entry.token});if(state.staff.role==='cashier'){anchor=entry.token;break;}this.forgetCashier(entry.token);anchor=null;}
    catch(err){if((err as {code?:string}).code!=='42501')throw err;this.forgetCashier(entry.token);anchor=null;}
   }
  }
  const token=await this.request<string>('cafe2_join_cashier_terminal',{p_code:code,p_token:anchor});
  const state=await this.request<View>('cafe2_snapshot',{p_token:token});
  this.activateCashier(token,state);
 }
 memberCampaign(update?:{percent:number;productId:string;threshold:number;rewardProductId?:string|null}){return this.request<{percent:number;productId:string;threshold:number;rewardProductId?:string|null}>('cafe2_member_campaign',{p_token:this.token,...(update?{p_percent:update.percent,p_product:update.productId,p_threshold:update.threshold,p_reward_product:update.rewardProductId??null}:{})});}
 deleteStaff(id:string){return this.request<View>('cafe2_delete_staff',{p_token:this.token,p_member:id});}
 pickupSettings(enabled?:boolean){return this.request<{enabled:boolean;key:string|null}>('cafe2_pickup_settings',{p_token:this.token,...(typeof enabled==='boolean'?{p_enabled:enabled}:{})});}
 pickupQueue(){return this.request<PickupOrder[]>('cafe2_pickup_queue',{p_token:this.token});}
 pickupStep(id:string,step:PickupStep){return this.request<PickupStatus>('cafe2_pickup_step',{p_token:this.token,p_id:id,p_step:step});}
 guestTableCode(table:number,rotate=false){return this.request<string>('cafe2_guest_qr',{p_token:this.token,p_table:table,p_rotate:rotate});}
 readGuestQueue(){return this.request<GuestOrder[]>('cafe2_guest_queue',{p_token:this.token});}
 decideGuestOrder(id:string,accept:boolean){return this.request<GuestOrderStatus>('cafe2_guest_decide',{p_token:this.token,p_id:id,p_accept:accept});}
 readCompanyLogo(){return this.request<string>('cafe2_company_logo',{p_token:this.token});}
 readStaffAvatars(ids:string[]){return this.request<Record<string,string>>('cafe2_staff_avatars',{p_token:this.token,p_members:ids});}
 readStaffProfile(id:string){return this.request<StaffProfile>('cafe2_read_profile',{p_token:this.token,p_member:id});}
 seedMenu(){return this.request<View>('cafe2_seed_menu',{p_token:this.token});}
 invite(id:string){return this.request<string>('cafe2_invite',{p_token:this.token,p_member:id});}
 async logout(){
  if(this.pending)throw new Error('Bekleyen işlemi doğrulamadan çıkış yapmayın.');
  // Keep the manager's first device accessible: other managers are not required to exist.
  const state=await this.load();
  if(state?.staff.role==='manager')throw new Error('Yönetici oturumu bu cihazda açık kalır.');
  if(this.token)await this.request('cafe2_leave',{p_token:this.token});
  if(cashierTerminal)this.forgetCashier(this.terminalToken);else localStorage.removeItem(sessionKey);
 }
 async send(action:Action):Promise<View>{
  if(!this.token)throw new Error('Bu cihaz bağlı değil.');
  if(this.pending)throw new Error('Önce bekleyen işlemi tekrar deneyin.');
  return this.companyAction({action,id:crypto.randomUUID(),userId:this.userId});
 }
 async retry():Promise<View>{const p=this.pending;if(!p||p.userId!==this.userId)throw new Error('Bekleyen işlem bulunamadı.');return this.companyAction(p);}
 private async companyAction(p:Pending):Promise<View>{
  const key=this.pendingKey;sessionStorage.setItem(key,JSON.stringify(p));
  try{const s=await this.request<View>(p.action.type==='counter_sale'?'cafe2_counter_sale':p.action.type==='set_company_details'&&p.action.logo!==undefined?'cafe2_update_company_logo':'cafe2_action',{p_token:this.token,a:p.action,request_id:p.id});sessionStorage.removeItem(key);return s;}
  catch(err){if(['P0001','22P02','23503','22003','22023','42501','23514','PGRST202'].includes((err as {code?:string}).code||''))sessionStorage.removeItem(key);throw err;}
 }
}

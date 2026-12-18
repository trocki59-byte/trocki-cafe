import {CafeClient,type Pending} from './client.ts';
import {deployedConnection} from './deployment.ts';
import type {Action,View,StaffProfile} from '../domain/bill.ts';

export const companyMode=location.pathname.split('/').filter(Boolean).includes('isletme');
export type CompanyInfo={name:string;address:string;phone:string;email:string;taxOffice:string;taxNumber:string};
export type SetupStaff={name:string;role:'cashier'|'waiter'};
const sessionKey='trocki-cafe-company-device-v1';
export class BusinessClient extends CafeClient {
 constructor(){super();this.supabase=null;}
 get isDemo(){return false;}
 private get token(){return localStorage.getItem(sessionKey)||'';}
 get pendingKey(){return 'trocki-cafe-company-pending:'+this.userId;}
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
  if(!this.token)return null;
  try{const state=await this.request<View>('cafe2_snapshot',{p_token:this.token});this.userId=state.staff.id;return state;}
  catch(err){if((err as {code?:string}).code==='42501'){localStorage.removeItem(sessionKey);return null;}throw err;}
 }
 async create(code:string,info:CompanyInfo,name:string,staff:SetupStaff[],logo?:string){
  const token=await this.request<string>(logo?'cafe2_setup_with_logo':'cafe2_setup',{p_license:code,p_info:info,p_manager:name,p_staff:staff,...(logo?{p_logo:logo}:{})});
  localStorage.setItem(sessionKey,token);
 }
 async join(code:string){const token=await this.request<string>('cafe2_join',{p_code:code});localStorage.setItem(sessionKey,token);}
 deleteStaff(id:string){return this.request<View>('cafe2_delete_staff',{p_token:this.token,p_member:id});}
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
  localStorage.removeItem(sessionKey);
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

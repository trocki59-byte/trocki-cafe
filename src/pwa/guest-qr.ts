const pattern=/^[a-f0-9]{64}$/;
export function guestAppUrl(base:string){return new URL('isletme/musteri/',base);}
export function readGuestTableQr(payload:string,base:string):string|null{
 try{
  const url=new URL(payload), app=guestAppUrl(base), old=new URL('isletme/',base);
  if(url.origin!==app.origin||url.username||url.password)return null;
  if(!(url.pathname===app.pathname&&url.search===''||url.pathname===old.pathname&&url.search==='?musteri=1'))return null;
  const code=new URLSearchParams(url.hash.slice(1)).get('masa');
  return code&&pattern.test(code)?code:null;
 }catch{return null;}
}

const prefix='trocki-cafe-device:';
const codePattern=/^[0-9a-f]{64}$/;
const publicOrigin='https://trocki59-byte.github.io';
const installPath='/trocki-cafe/isletme/';
export function deviceQrPayload(code:string):string {
 if(!codePattern.test(code)) throw new Error('Geçersiz cihaz kodu.');
 return publicOrigin+installPath+'?kur=1#cihaz='+code;
}
export function readDeviceQr(payload:string):string|null {
 if(payload.startsWith(prefix)){
  const code=payload.slice(prefix.length);
  return codePattern.test(code)?code:null;
 }
 try{
  const url=new URL(payload);
  if(url.origin!==publicOrigin||url.pathname!==installPath||url.username||url.password||url.search!=='?kur=1')return null;
  const code=new URLSearchParams(url.hash.slice(1)).get('cihaz');
  return code&&codePattern.test(code)?code:null;
 }catch{return null;}
}
export async function makeDeviceQr(code:string):Promise<string>{
 const {default:qrcode}=await import('qrcode-generator');
 const qr=qrcode(0,'M');
 qr.addData(deviceQrPayload(code));qr.make();
 return qr.createDataURL(7,28);
}

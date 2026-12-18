const prefix='trocki-cafe-device:';
const codePattern=/^[0-9a-f]{64}$/;
export function deviceQrPayload(code:string):string {
 if(!codePattern.test(code)) throw new Error('Geçersiz cihaz kodu.');
 return prefix+code;
}
export function readDeviceQr(payload:string):string|null {
 if(!payload.startsWith(prefix))return null;
 const code=payload.slice(prefix.length);
 return codePattern.test(code)?code:null;
}
export async function makeDeviceQr(code:string):Promise<string>{
 const {default:qrcode}=await import('qrcode-generator');
 const qr=qrcode(0,'M');
 qr.addData(deviceQrPayload(code));qr.make();
 return qr.createDataURL(7,28);
}

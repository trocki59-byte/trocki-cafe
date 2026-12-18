import test from 'node:test';
import assert from 'node:assert/strict';
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';
import {makeDeviceQr,readDeviceQr,deviceQrPayload} from '../src/pwa/device-qr.ts';
test('private device QR encodes the full token and rejects unrelated codes',async()=>{
 const token='0123456789abcdef'.repeat(4);const payload=deviceQrPayload(token);assert.equal(readDeviceQr(payload),token);
 for(const invalid of [token,'https://example.test/'+token,'trocki-cafe-device:'+token+'0','trocki-cafe-device:'+token.slice(1)])assert.equal(readDeviceQr(invalid),null);
 assert.match(await makeDeviceQr(token),/^data:image\/gif;base64,/);
 const url=new URL(payload);
 assert.equal(url.origin,'https://trocki59-byte.github.io');
 assert.equal(url.pathname,'/trocki-cafe/isletme/');
 assert.equal(url.search,'?kur=1');
 assert.equal(url.hash,'#cihaz='+token);
 assert.equal(readDeviceQr('trocki-cafe-device:'+token),token);
 assert.equal(readDeviceQr(payload.replace('trocki59-byte.github.io','example.org')),null);
 assert.equal(readDeviceQr(payload.replace('#cihaz=','&cihaz=')),null);
 const qr=qrcode(0,'M');qr.addData(payload);qr.make();
 const n=qr.getModuleCount(),s=7,margin=4,w=(n+2*margin)*s;
 const pixels=new Uint8ClampedArray(w*w*4).fill(255);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))
 for(let i=0;i<s;i++)for(let j=0;j<s;j++){
  const p=(((y+margin)*s+i)*w+(x+margin)*s+j)*4;pixels.fill(0,p,p+3);
 }
 const decoded=jsQR(pixels,w,w);assert.ok(decoded);assert.equal(readDeviceQr(decoded.data),token);
});

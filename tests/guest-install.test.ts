import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readGuestTableQr} from '../src/pwa/guest-qr.ts';
const base='https://example.test/trocki-cafe/',key='a'.repeat(64);
test('customer scanner recognizes both current and previously printed table codes, not staff or other hosts',()=>{
 const read=(path:string)=>readGuestTableQr(new URL(path,base).href,base);
 assert.equal(read('isletme/musteri/#masa='+key),key);
 assert.equal(read('isletme/?musteri=1#masa='+key),key);
 assert.equal(read('isletme/?kur=1#cihaz='+key),null);
 assert.equal(read('https://other.test/trocki-cafe/isletme/musteri/#masa='+key),null);
 assert.equal(read('isletme/musteri/#masa=wrong'),null);
});
test('a separate customer app installs without preserving any table credential',()=>{
 const path=new URL('../isletme/musteri/',import.meta.url);
 const manifest=JSON.parse(readFileSync(new URL('manifest.webmanifest',path),'utf8'));
 for(const k of ['id','scope','start_url'])assert.equal(manifest[k],'./');
 assert.match(manifest.name,/Menü/);
 assert.match(readFileSync(new URL('index.html',path),'utf8'),/isletme\/musteri\/manifest.webmanifest/);
});

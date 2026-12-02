import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
test('daldan yayınlanan kök HTML yalnızca mevcut derlenmiş dosyaları yükler',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.ok(!html.includes('/src/main.ts'),'Pages doğrudan TypeScript kaynak dosyası yayınlamamalı');
 const scripts=[...html.matchAll(/<script[^>]+src="([^"]+)"/g)];assert.ok(scripts.length);
 for(const [,src] of scripts){assert.match(src,/^\.\/assets\/.*\.js$/);assert.ok(existsSync(resolve(import.meta.dirname,'..',src)),`Eksik yayın dosyası: ${src}`);}
 for(const [,src] of html.matchAll(/<link[^>]+href="([^"]+)"/g))assert.ok(existsSync(resolve(import.meta.dirname,'..',src)),`Eksik bağlantı: ${src}`);
});

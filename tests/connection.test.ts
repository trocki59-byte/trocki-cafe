import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveConnection} from '../src/data/connection.ts';
const defaults={url:'https://cafe.example.test',key:'sb_publishable_default'};
test('yeni cihaz hazır kafe bağlantısını kullanır',()=>{assert.deepEqual(resolveConnection(null,defaults),defaults);});
test('deneme modu tercihi otomatik bağlantıyı kapatır',()=>{assert.equal(resolveConnection(JSON.stringify({mode:'demo'}),defaults),null);});
test('cihazın açıkça seçtiği farklı proje korunur',()=>{const selected={url:'https://other.example.test',key:'sb_publishable_other'};assert.deepEqual(resolveConnection(JSON.stringify(selected),defaults),selected);});
test('bozuk ayar güvenli varsayılan bağlantıya döner',()=>{assert.deepEqual(resolveConnection('{broken',defaults),defaults);assert.equal(resolveConnection(null,null),null);});

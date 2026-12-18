import test from 'node:test';
import assert from 'node:assert/strict';
import {pickupShopUrl, readPickupEntry, pickupManifestUrl} from '../src/data/pickup.ts';
const base='https://example.test/trocki-cafe/';
const a='a'.repeat(64), b='b'.repeat(64);
const url=(s:string)=>new URL(s,base);
test('dedicated cafe installers preserve their own identity and ignore another cafe preference',()=>{
 assert.equal(pickupShopUrl(base,a,true),base+'isletme/musteri/?kafe='+a+'&kur=1');
 assert.equal(readPickupEntry(url('isletme/musteri/?kafe='+b),a),b);
 assert.equal(readPickupEntry(url('isletme/musteri/?kafe=no'),a),'');
 assert.equal(readPickupEntry(url('isletme/musteri/#gelal='+b),a),b);
 assert.equal(readPickupEntry(url('isletme/musteri/'),a),a);
 assert.equal(readPickupEntry(url('isletme/musteri/?kafe='+b+'#masa='+a),a),'');
 assert.equal(pickupManifestUrl('https://api.example.test',b),'https://api.example.test/functions/v1/cafe-pickup-manifest?kafe='+b);
});

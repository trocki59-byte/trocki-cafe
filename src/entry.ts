import './styles.css';
import './customer.css';
// The guest menu never starts the staff app or reads its sessions.
import {pickupManifestUrl,readPickupEntry,rememberedPickup,pickupShopUrl} from './data/pickup.ts';
import {deployedConnection} from './data/deployment.ts';
import {guestAppUrl,readGuestTableQr} from './pwa/guest-qr.ts';
const base=new URL(import.meta.env.BASE_URL,document.baseURI).href;
const guest=guestAppUrl(base);
if(location.pathname===guest.pathname){
 const current=new URL(location.href), shop=readPickupEntry(current,rememberedPickup());
 // Choose the café manifest before attaching rel=manifest: do not fetch a
 // generic start URL first, which an installed shortcut may retain.
 const manifest=document.querySelector<HTMLLinkElement>('link[data-customer-manifest], link[rel="manifest"]');
 if(manifest){
  if(shop){manifest.crossOrigin='anonymous';manifest.href=pickupManifestUrl(deployedConnection.url,shop);}
  manifest.rel='manifest';
 }
 if(shop){
  if(new URLSearchParams(current.hash.slice(1)).has('gelal')){
   // Previously printed QR codes keep working; canonical links carry the cafe into installation.
   history.replaceState(null,'',pickupShopUrl(base,shop,current.searchParams.get('kur')==='1'));
  }
 }
 void import('./customer.ts');
}else if(location.pathname===new URL('isletme/',base).pathname&&new URLSearchParams(location.search).get('musteri')==='1'){
 const code=readGuestTableQr(location.href,base);
 if(code)guest.hash='masa='+code;
 location.replace(guest.href);
}else{
 void import('./main.ts');
}

import './styles.css';
import './customer.css';
// The guest menu never starts the staff app or reads its sessions.
import {guestAppUrl,readGuestTableQr} from './pwa/guest-qr.ts';
const base=new URL(import.meta.env.BASE_URL,document.baseURI).href;
const guest=guestAppUrl(base);
if(location.pathname===guest.pathname){
 void import('./customer.ts');
}else if(location.pathname===new URL('isletme/',base).pathname&&new URLSearchParams(location.search).get('musteri')==='1'){
 const code=readGuestTableQr(location.href,base);
 if(code)guest.hash='masa='+code;
 location.replace(guest.href);
}else{
 void import('./main.ts');
}

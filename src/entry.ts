import './styles.css';
import './customer.css';
// The guest menu never starts the staff app or reads its sessions.
if(new URLSearchParams(location.search).get('musteri')==='1'){
 void import('./customer.ts');
}else{
 void import('./main.ts');
}

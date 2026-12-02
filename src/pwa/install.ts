interface InstallPrompt extends Event {
 prompt():Promise<void>;
 userChoice:Promise<{outcome:'accepted'|'dismissed';platform:string}>;
}
let deferred:InstallPrompt|null=null;
let installed=window.matchMedia('(display-mode: standalone)').matches||Boolean((navigator as Navigator&{standalone?:boolean}).standalone);
export function isInstalled(){return installed;}
export async function requestInstallation():Promise<'accepted'|'dismissed'|'instructions'|'installed'> {
 if(installed)return 'installed';
 const prompt=deferred;
 if(!prompt)return 'instructions';
 deferred=null;
 await prompt.prompt();
 return (await prompt.userChoice).outcome;
}
function updateButtons(){
 document.querySelectorAll<HTMLButtonElement>('[data-action="install-app"]').forEach(button=>{
  if(installed){button.classList.add('is-installed');button.disabled=true;button.setAttribute('aria-label','Uygulama modunda açık');const text=button.querySelector('[data-install-label]');if(text)text.textContent='Uygulama';}
 });
}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferred=event as InstallPrompt;});
window.addEventListener('appinstalled',()=>{installed=true;deferred=null;updateButtons();});
window.matchMedia('(display-mode: standalone)').addEventListener('change',event=>{installed=event.matches;updateButtons();});
export function registerInstallation(){
 if(import.meta.env.PROD&&'serviceWorker' in navigator){
  void navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js',{scope:import.meta.env.BASE_URL,updateViaCache:'none'}).catch(()=>{/* The online application remains usable if registration is unavailable. */});
 }
}

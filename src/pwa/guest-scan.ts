import {guestAppUrl,readGuestTableQr} from './guest-qr.ts';
import {pickupShopUrl,readPickupInstallQr} from '../data/pickup.ts';
export async function scanTable(dialog:HTMLDialogElement,base:string){return scanGuest(dialog,base,false);}
export async function scanPickupInstall(dialog:HTMLDialogElement,base:string){return scanGuest(dialog,base,true);}
async function scanGuest(dialog:HTMLDialogElement,base:string,pickup:boolean){
 const status=dialog.querySelector<HTMLElement>('[role=status]')!,video=dialog.querySelector<HTMLVideoElement>('video')!;
 let stream:MediaStream|null=null,frame=0,stopped=false;
 const stop=()=>{stopped=true;cancelAnimationFrame(frame);stream?.getTracks().forEach(track=>track.stop());video.srcObject=null;document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',stop);};
 const hide=()=>{if(document.hidden)dialog.close();};
 dialog.addEventListener('close',stop,{once:true});
 document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',stop);
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error();
  stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:720},height:{ideal:720}}});
  if(stopped||!dialog.open){stream.getTracks().forEach(t=>t.stop());return;}
  video.srcObject=stream;await video.play();
  const {default:decode}=await import('jsqr');
  if(stopped)return;
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)throw Error();
  status.textContent=pickup?'Gel-Al kurulum QR kodunu çerçeveye tut.':'Masa QR kodunu çerçeveye tut.';
  let last=0;
  const tick=(now:number)=>{
   if(stopped||!dialog.open)return;
   if(now-last>=180&&video.readyState>=2&&video.videoWidth&&video.videoHeight){
    last=now;const scale=Math.min(1,480/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    const qr=decode(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{inversionAttempts:'attemptBoth'});
    if(qr){
     const code=pickup?readPickupInstallQr(qr.data,base):readGuestTableQr(qr.data,base);
     if(code){
      const u=guestAppUrl(base);u.hash='masa='+code;dialog.close();
      if(pickup)location.replace(pickupShopUrl(base,code));else if(u.href!==location.href)location.assign(u.href);
      return;
     }
     status.textContent=pickup?'Bu bir Gel-Al kurulum QR kodu değil.':'Bu bir Troçki Kafe masa QR kodu değil.';
    }
   }
   frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);
 }catch{if(!stopped&&dialog.open){stop();status.textContent=pickup?'Kamera açılamadı. Kameraya izin ver veya aşağıya Gel-Al bağlantısını yapıştır.':'Kamera açılamadı. Kameraya izin ver ya da telefonun normal kamerasıyla masa QR kodunu okut.';}}
}

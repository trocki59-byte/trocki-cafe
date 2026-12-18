const origin='https://trocki59-byte.github.io';
const base=origin+'/trocki-cafe/';
const headers={
 'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS',
 'Content-Type':'application/manifest+json; charset=utf-8','Cache-Control':'public, max-age=300','Vary':'Origin'
};
const error=(status:number)=>new Response('{"error":"Manifest unavailable"}',{status,headers:{...headers,'Cache-Control':'no-store'}});
Deno.serve(async req=>{
 const from=req.headers.get('origin');
 if(from&&from!==origin)return error(403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='GET')return error(405);
 const code=new URL(req.url).searchParams.get('kafe')??'';
 if(!/^[a-f0-9]{64}$/.test(code))return error(404);
 const provider=Deno.env.get('SUPABASE_URL');
 const key=Deno.env.get('SUPABASE_ANON_KEY');
 if(!provider||!key)return error(503);
 try{
  const result=await fetch(provider+'/rest/v1/rpc/cafe2_pickup_menu',{
   method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({p_key:code}),
   redirect:'error',signal:AbortSignal.timeout(7000)
  });
  if(!result.ok)return error(result.status===400?404:503);
  const menu=await result.json();
  const name=typeof menu?.name==='string'?menu.name.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,70):'';
  if(!name)return error(404);
  const scope=base+'isletme/musteri/';
  const start=scope+'?kafe='+code;
  return new Response(JSON.stringify({
   id:start,scope,start_url:start,name:name+' · Gel-Al',short_name:name,lang:'tr',
   description:name+' Gel-Al müşteri uygulaması',display:'standalone',theme_color:'#1a5042',background_color:'#f5f3ec',
   icons:[
    {src:base+'icons/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
    {src:base+'icons/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
    {src:base+'icons/maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}
   ]
  }),{headers});
 }catch{return error(503);}
});

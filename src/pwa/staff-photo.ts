// Re-encode in the browser: no original image, filename or EXIF is uploaded.
export async function staffPhotoJpeg(file:File):Promise<string>{
 if(file.size>20*1024*1024)throw Error('Fotoğraf 20 MB’den küçük olmalı.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();
  img.src=url;
  try{await img.decode();}catch{throw Error('Fotoğraf açılamadı. Bir JPEG veya PNG seçin.');}
  if(!img.naturalWidth||!img.naturalHeight)throw Error('Fotoğraf boş veya bozuk.');
  const r=Math.min(1,480/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(img.naturalWidth*r));canvas.height=Math.max(1,Math.round(img.naturalHeight*r));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Fotoğraf hazırlanamadı.');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  for(const quality of [0.86,0.72,0.58,0.46]){
   const encoded=canvas.toDataURL('image/jpeg',quality);
   if(encoded.startsWith('data:image/jpeg;base64,')&&encoded.length<=174000)return encoded;
  }
  throw Error('Bu fotoğraf çok büyük. Daha küçük bir fotoğraf seçin.');
 }finally{URL.revokeObjectURL(url);}
}

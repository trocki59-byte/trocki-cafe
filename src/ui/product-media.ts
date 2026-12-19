import type {Product} from '../domain/bill.ts';
function image(p:Product){if(['pastry','simit','borek','pizza','baklava','cookie-new','water','drink','iced-coffee'].includes(p.icon))return p.icon;if(p.icon==='cheesecake'||p.icon==='berry')return 'cheesecake';if(p.category==='Kuru Pastalar')return 'cookie';if(p.category==='Çaylar')return 'tea';if(p.icon==='latte')return 'latte';if(p.category==='Kahveler')return 'coffee';return 'cake';}
const drinkCells=new Map([
 'kola','kola-sekersiz-kutu-330','gazoz','portakalli-gazoz',
 'limonlu-gazoz-kutu-330','tonik-kutu-330','soguk-cay-limon-kutu-330','soguk-cay-seftali-kutu-330',
 'portakal-suyu-kutu-330','visne-suyu-kutu-330','karisik-meyve-suyu-kutu-330','enerji-icecegi-kutu-250',
 'portakal-suyu-karton-200','seftali-suyu-karton-200','visne-suyu-karton-200','karisik-meyve-suyu-karton-200',
].map((id,index)=>[id,index]));
const drinkExtraCells=new Map([
 'sprite-kutu','7up-kutu','yedigun-kutu','uludag-gazoz-kutu',
 'schweppes-tonik-kutu','red-bull-kutu','coca-cola-zero-kutu','lipton-limon-kutu',
 'maden-suyu-sade','maden-suyu-limonlu','maden-suyu-meyveli','maden-suyu-elma-sise',
 'maden-suyu-cilek-sise','maden-suyu-nar-sise','maden-suyu-mandalina-sise','maden-suyu-karpuz-sise',
].map((id,index)=>[id,index]));
const brandPackImages=new Map([
 ['coca-cola-kutu-250','coca-cola-kutu'],['pepsi-kutu','pepsi-kutu'],['fanta-kutu-330','fanta-kutu'],['lipton-seftali-kutu','lipton-seftali-kutu'],
]);
const isCan=(p:Product)=>p.category==='Su ve İçecekler'&&/\bkutu\b/i.test(p.name)&&!/\bkarton\b/i.test(p.name);
const isCarton=(p:Product)=>p.category==='Su ve İçecekler'&&/\bkarton\b/i.test(p.name);
const isMineralBottle=(p:Product)=>p.category==='Su ve İçecekler'&&(/\bmaden suyu\b/i.test(p.name)||p.id.startsWith('maden-suyu-'))&&!isCan(p);
const packaged=(p:Product)=>isCan(p)||isCarton(p)||isMineralBottle(p);
export function categoryMatches(p:Product,c:string){return c==='Tümü'||(c==='Kutu İçecekler'?isCan(p):c==='Karton Meyve Suyu'?isCarton(p):c==='Şişe Maden Suları'?isMineralBottle(p):p.category===c);}
export function productMedia(p:Product,eager=false){
 const loading=eager?"eager":"lazy";
 const exact=brandPackImages.get(p.id);
 if(exact)return `<img class="drink-pack-photo" src="${import.meta.env.BASE_URL}images/${exact}.webp" alt="" loading="${loading}"/>`;
 const extra=drinkExtraCells.get(p.id),cell=extra??drinkCells.get(p.id);
 if(cell!==undefined&&packaged(p))return `<span aria-hidden="true" class="drink-pack-shot${extra===undefined?'':' drink-pack-shot--extra'}" style="--pack-x:${(cell%4)*100/3}%;--pack-y:${Math.floor(cell/4)*100/3}%"></span>`;
 return `<img src="${import.meta.env.BASE_URL}images/${image(p)}.jpg" alt="" loading="${loading}"/>`;
}

export function packageTabs(products:Product[]){
 return [...(products.some(isCan)?['Kutu İçecekler']:[]),...(products.some(isCarton)?['Karton Meyve Suyu']:[]),...(products.some(isMineralBottle)?['Şişe Maden Suları']:[])];
}
export function hasPackagingArt(p:Product){
 return packaged(p)&&(drinkCells.has(p.id)||drinkExtraCells.has(p.id)||brandPackImages.has(p.id));
}

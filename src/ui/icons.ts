export function icon(name:string,size=20){const paths:Record<string,string>={
 install:'<path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/>',
 coffee:'<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 9h2a3 3 0 0 1 0 6h-2M7 3v2m4-2v2M2 22h18"/>',
 tables:'<rect x="3" y="5" width="18" height="10" rx="3"/><path d="M6 15v5m12-5v5M8 2h8M8 18h8"/>',
 products:'<path d="M3 9h18v12H3zM3 9l3-6h12l3 6M9 9V3m6 6V3M9 14h6"/>',
 reports:'<path d="M4 3v18h17M8 16v-5m5 5V6m5 10V9"/>',
 settings:'<path d="m9 3-1 3-3 1v4l2 2-1 3 3 3 3-1 3 1 3-3-1-3 2-2V7l-3-1-1-3z"/><circle cx="12" cy="11" r="3"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',
 card:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h3"/>',cash:'<rect x="2" y="5" width="20" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M5 9v6m14-6v6"/>',
 check:'<path d="m5 12 4 4L19 6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 logout:'<path d="M9 4H4v16h5m5-13 5 5-5 5m-6-5h11"/>',user:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 receipt:'<path d="M5 3h14v19l-3-2-4 2-4-2-3 2zM9 8h6M9 12h6M9 16h3"/>',
 book:'<path d="M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3zM12 6v16"/>',
 chevron:'<path d="m9 5 7 7-7 7"/>',refresh:'<path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/>',
 edit:'<path d="m15 4 5 5M4 20l5-1L21 7l-5-5L4 14z"/>',trash:'<path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
 };
 return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.coffee}</svg>`;
}
export const escape=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

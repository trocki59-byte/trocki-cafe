export interface Connection {url:string;key:string}
export function resolveConnection(stored:string|null,defaults:Connection|null):Connection|null {
 try {
  const value=JSON.parse(stored||'null');
  if(value?.mode==='demo')return null;
  if(typeof value?.url==='string'&&typeof value?.key==='string'&&value.url&&value.key)return {url:value.url,key:value.key};
 }catch{}
 return defaults;
}

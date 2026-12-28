// real Chrome file system (OPFS) + network delay; storage and IndexedDB are per person
(function(){
  const LAT=window.__LAT||8, slp=ms=>new Promise(r=>setTimeout(r,ms));
  const mem={}; Object.defineProperty(window,'localStorage',{value:{getItem:k=>k in mem?mem[k]:null,setItem:(k,v)=>{mem[k]=String(v)},removeItem:k=>{delete mem[k]},clear:()=>{for(const k in mem)delete mem[k]}}});
  const kv={}; const rq=v=>{const q={};setTimeout(()=>{q.result=v;q.onsuccess&&q.onsuccess({target:q})},0);return q};
  const store={get:k=>rq(kv[k]),put:(v,k)=>{kv[k]=v;return rq(k)},delete:k=>{delete kv[k];return rq()}};
  const db={createObjectStore:()=>store,objectStoreNames:{contains:()=>true},transaction:()=>{const t={objectStore:()=>store};setTimeout(()=>t.oncomplete&&t.oncomplete(),1);return t},close(){}};
  Object.defineProperty(window,'indexedDB',{value:{open:()=>rq(db)}});
  const P=FileSystemHandle.prototype; P.queryPermission=async()=>'granted'; P.requestPermission=async()=>'granted';
  const F=FileSystemFileHandle.prototype, gf=F.getFile, cw=F.createWritable;
  F.getFile=async function(){await slp(LAT);return gf.call(this)}; F.createWritable=async function(o){await slp(LAT);const w=await cw.call(this,o);const c=w.close.bind(w);w.close=async()=>{await slp(LAT);return c()};return w};
  async function dir(p){let d=await navigator.storage.getDirectory();for(const x of p.split('/').filter(Boolean))d=await d.getDirectoryHandle(x,{create:true});return d}
  window.__dir=dir; window.showDirectoryPicker=async o=>dir(o&&o.id==='lcLayRoot'?'lay':'data');
  window.showOpenFilePicker=async o=>[await (await dir('pick')).getFileHandle(window.__pick)];
  window.__put=async(p,url)=>{const a=p.split('/'),n=a.pop(),d=await dir(a.join('/')),h=await d.getFileHandle(n,{create:true}),w=await cw.call(h);await w.write(await (await fetch(url)).arrayBuffer());await w.close()};
  window.__h=async p=>{const a=p.split('/'),n=a.pop();return (await dir(a.join('/'))).getFileHandle(n)};
  window.__dump=async p=>{const o={};async function wk(d,pre){for await(const[n,h]of d.entries()){if(h.kind==='directory')await wk(h,pre+n+'/');else if(/jsonl?$/.test(n)){for(let i=0;i<5;i++)try{o[pre+n]=await (await gf.call(h)).text();break}catch(e){await slp(20)}}}}await wk(await dir(p),'');return o};
  window.prompt=()=>window.__prompt||'ghi chú'; window.confirm=()=>true; window.alert=m=>{(window.__al=window.__al||[]).push(m)};
})();

// Engine files and piece data are part of this distribution.
const ENGINES = /*MANIFEST*/;
const offlineFile = document.getElementById('standalone') !== null;
const assetCache = 'vesper-engine-v1';
const sharedThreads = !offlineFile && Boolean(ENGINES.multi) && window.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
function decode64(text) {
  const s = atob(text.trim()), out = new Uint8Array(s.length);
  for (let i=0;i<s.length;i++) out[i]=s.charCodeAt(i);
  return out;
}
function prettySize(n) { return (n/1048576).toFixed(1).replace('.',',')+' МБ'; }
async function fetchEnginePart(path, size, signal, progress) {
  const data=new Uint8Array(size);
  let offset=0;
  async function download(rangeEnd) {
    const local=new AbortController(), stop=()=>local.abort();
    signal.throwIfAborted();signal.addEventListener('abort',stop,{once:true});
    let timer;
    const watch=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>local.abort(Error('Загрузка пакета Stockfish прервалась. Уже загруженные части сохранены.')),30000);
    };
    watch();
    try {
      const headers=rangeEnd===undefined?undefined:{Range:'bytes='+offset+'-'+rangeEnd};
      const response=await fetch(path,{headers,signal:local.signal,credentials:'same-origin'});
      if(!response.ok)throw Error('HTTP '+response.status);
      let end=size;
      if(response.status===206){
        const range=response.headers.get('Content-Range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
        if(!range||+range[1]!==offset||+range[3]!==size||+range[2]>=size||+range[2]<offset||
          (rangeEnd!==undefined&&+range[2]>rangeEnd))throw Error('Неверный диапазон пакета Stockfish.');
        end=+range[2]+1;
      }else if(offset){
        offset=0;progress(0);
      }
      const append=bytes=>{
        if(offset+bytes.length>end)throw Error('Размер пакета Stockfish больше ожидаемого.');
        data.set(bytes,offset);offset+=bytes.length;progress(offset);watch();
      };
      if(response.body?.getReader){
        const reader=response.body.getReader();
        for(;;){
          const {done,value}=await reader.read();
          if(done)break;
          append(value);
        }
      }else append(new Uint8Array(await response.arrayBuffer()));
      if(offset!==end)throw Error('Пакет Stockfish загружен не полностью.');
    }catch(error){
      const failure=local.signal.reason||error;
      local.abort();
      throw failure;
    }finally{clearTimeout(timer);signal.removeEventListener('abort',stop);}
  }
  try {
    await download();
  }catch(error){
    signal.throwIfAborted();
    if(offset===size)throw error;
    while(offset<size)await download(Math.min(size-1,offset+524288-1));
  }
  if(offset!==size)throw Error('Пакет Stockfish загружен не полностью.');
  return data.buffer;
}
async function digest(buf) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),v=>v.toString(16).padStart(2,'0')).join('');
}
async function readPart(part,cache,signal,progress=()=>{}) {
  if(offlineFile){
    const data=decode64(document.getElementById('part-'+part.id).textContent);
    progress(data.byteLength);return data;
  }
  const path='./engine/'+part.id+'.bin';
  if(cache) {
    const saved=await cache.match(path);
    if(saved) {
      const buf=await saved.arrayBuffer();
      if(buf.byteLength===part.size && await digest(buf)===part.id){progress(part.size);return buf;}
      await cache.delete(path);
    }
  }
  let failure;
  for(let attempt=0;attempt<2;attempt++) {
    signal.throwIfAborted();
    try {
      progress(0);
      const buf=await fetchEnginePart(path,part.size,signal,progress);
      if(buf.byteLength!==part.size || await digest(buf)!==part.id) throw Error('Неверный размер или контрольная сумма пакета');
      if(cache) {try{await cache.put(path,new Response(buf));}catch{ /* A full cache need not prevent play. */ }}
      progress(part.size);
      return buf;
    } catch(e){failure=e;}
  }
  throw failure;
}
async function loadEngineParts(parts,consume) {
  let next=0;
  await Promise.all(Array.from({length:Math.min(5,parts.length)},async()=>{
    while(next<parts.length){
      const index=next++;
      await consume(parts[index],index);
    }
  }));
}
function engineDownloadProgress(total,report) {
  const received=new Map();
  let downloaded=0,last=0;
  return part=>bytes=>{
    downloaded+=bytes-(received.get(part.id)||0);
    received.set(part.id,bytes);
    if(downloaded===total||Date.now()-last>=150){
      report(downloaded,total);last=Date.now();
    }
  };
}
async function assemble(kind,signal,progress) {
  await offlinePreparation?.promise;
  signal.throwIfAborted();
  const spec=ENGINES[kind];let cache=null;
  if(!offlineFile && window.caches) {try{cache=await caches.open(assetCache)}catch{}}
  progress(0,spec.size);
  const countBytes=engineDownloadProgress(spec.size,progress);
  const load=async part=>new Uint8Array(await readPart(part,cache,signal,countBytes(part)));
  const first=await load(spec.parts[0]);
  if(kind==='lite')return offlineFile?first.buffer:new Blob([first],{type:'application/wasm'});
  const view=new DataView(first.buffer,first.byteOffset,first.byteLength);
  const out=new Uint8Array(view.getUint32(0,true)),count=view.getUint32(4,true),spans=[];
  let off=8,dest=0;
  for(let i=0;i<count;i++){
    const literal=view.getUint32(off,true),src=view.getUint32(off+4,true),length=view.getUint32(off+8,true);
    off+=12;out.set(first.subarray(off,off+literal),dest);off+=literal;dest+=literal;
    if(length)spans.push({src,dest,length});dest+=length;
  }
  let offset=0;
  const parts=spec.parts.slice(1), offsets=parts.map(part=>{
    const start=offset;offset+=part.size;return start;
  });
  await loadEngineParts(parts,async(part,index)=>{
    const bytes=await load(part),start=offsets[index],end=start+bytes.length;
    for(const s of spans){
      const a=Math.max(start,s.src),b=Math.min(end,s.src+s.length);
      if(a<b)out.set(bytes.subarray(a-start,b-start),s.dest+a-s.src);
    }
  });
  signal.throwIfAborted();return offlineFile?out.buffer:new Blob([out],{type:'application/wasm'});
}
class LocalEngine {
  constructor(){this.generation=0;this.cancel();}
  cancel() {
    this.generation++;this.abort?.abort();this.worker?.terminate();this.worker=null;this.pending=null;
    clearTimeout(this.timer);this.kind=null;this.ready=false;this.options=new Map();
    for(const url of this.urls||[]) URL.revokeObjectURL(url);this.urls=[];
  }
  alarm(ms,callback){clearTimeout(this.timer);this.timer=setTimeout(callback,ms);}
  async run(job) {
    if(this.pending || (this.kind && this.kind!==job.kind)) this.cancel();
    this.pending=job;
    const generation=this.generation;
    const fail=e=>{
      if(generation!==this.generation)return;
      this.cancel();job.fail(e instanceof Error?e.message:String(e));
    };
    this.onFail=fail;
    const launch=()=>{
      const w=this.worker;this.phase='config';
      const options=[['Hash', job.hash],['Skill Level',20],['UCI_LimitStrength',false],['Move Overhead',10],['MultiPV',job.pv],['UCI_ShowWDL',Boolean(job.wdl)]];
      if(job.kind==='multi') options.unshift(['Threads',job.threads]);
      for(const [name,value] of options)if(this.options.get(name)!==value){
        w.postMessage('setoption name '+name+' value '+value);this.options.set(name,value);
      }
      w.postMessage('isready');
      this.alarm(20000,()=>fail('Нет подтверждения настроек. Повторите запуск или уменьшите хеш.'));
    };
    this.launch=launch;
    if(this.ready){launch();return;}
    this.kind=job.kind;this.abort=new AbortController();
    try {
      const binary=await assemble(job.kind,this.abort.signal,job.progress);
      if(generation!==this.generation)return;
      let wasm,glue;
      if(offlineFile){
        // A file: worker can have a distinct opaque origin in WebKit. Transfer the
        // ArrayBuffer directly, so no worker ever has to fetch a parent-owned blob URL.
        wasm='vesper:embedded';
        const prelude=`let receiveEngine;
const embedded=new Promise(resolve=>{receiveEngine=resolve;});
self.addEventListener('message',e=>{if(e.data?.vesperWasm){e.stopImmediatePropagation();receiveEngine(e.data.vesperWasm);}},true);
const originalFetch=self.fetch.bind(self);
self.fetch=(url,...options)=>String(url)==='vesper:embedded'?embedded.then(blob=>new Response(blob,{headers:{'Content-Type':'application/wasm'}})):originalFetch(url,...options);
self.addEventListener('unhandledrejection',e=>self.postMessage('vesper error '+String(e.reason)));
`;
        glue=URL.createObjectURL(new Blob([prelude,document.getElementById('glue-'+job.kind).textContent],{type:'text/javascript'}));this.urls.push(glue);
      }else{
        wasm=URL.createObjectURL(binary);this.urls.push(wasm);
        glue=new URL('./engine/'+job.kind+'.js',location.href).href;
      }
      const worker=new Worker(glue+'#'+encodeURIComponent(wasm));this.worker=worker;
      if(offlineFile)worker.postMessage({vesperWasm:binary},[binary]);
      this.phase='boot';job.status('Запуск нейросети…');
      worker.onerror=e=>this.onFail(new Error(e.message||'Браузер остановил движок.'));
      worker.onmessage=e=>this.receive(String(e.data));
      worker.postMessage('uci');this.alarm(35000,()=>fail('Движок не ответил. Повторите запуск или выберите Lite.'));
    }catch(e){fail(e);}
  }
  stop() {
    if(this.phase!=='search'||!this.pending?.infinite)return false;
    this.worker.postMessage('stop');
    this.alarm(15000,()=>this.onFail(new Error('Движок не успел завершить расчёт.')));
    return true;
  }
  receive(line) {
    const job=this.pending;if(!job)return;
    if(line.startsWith('vesper error ')){this.onFail(new Error(line.slice(13)));return;}
    if(line==='uciok' && this.phase==='boot'){this.ready=true;this.launch();return;}
    if(line==='readyok' && this.phase==='config'){
      if(job.warmup){
        clearTimeout(this.timer);this.pending=null;this.phase='idle';job.done();return;
      }
      this.phase='search';this.worker.postMessage(job.position);
      const restrict=job.searchMove?' searchmoves '+job.searchMove:'';
      this.worker.postMessage((job.infinite?'go infinite':'go movetime '+job.ms)+restrict);
      job.status('Расчёт…');
      if(job.infinite)clearTimeout(this.timer);
      else this.alarm(job.ms+15000,()=>this.onFail(new Error('Расчёт прерван. Можно повторить позицию.')));
      return;
    }
    if(this.phase!=='search')return;
    if(line.startsWith('info depth ')){
      job.info(line);return;
    }
    if(line.startsWith('bestmove ')){
      clearTimeout(this.timer);this.pending=null;this.phase='idle';
      job.done(line.split(/\s+/)[1]);
    }
  }
}

const coachModelSource='https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf?download=true';
const coachModelPreference='vesper-coach-voice-1';
const coachModel=new class {
 instance=null;
 pending=null;
 controller=null;
 listeners=new Set();
 state={phase:'idle'};

 send(phase,message=''){
  this.state={phase,message};
  for(const listener of this.listeners)listener(this.state);
 }
 watch(listener){
  this.listeners.add(listener);listener(this.state);
  return ()=>this.listeners.delete(listener);
 }
 async load(file){
  if(this.pending)return this.pending;
  if(this.instance&&!file)return this.instance;
  const controller=new AbortController();
  this.controller=controller;
  this.send('loading','Запускаю языковую модель…');
  const pending=(async()=>{
   if(offlineFile)throw Error('Для языковой модели открой веб-версию в браузере.');
   const {Wllama,LoggerWithoutDebug}=await import(new URL('./chat-runtime/wllama.js',location.href));
   controller.signal.throwIfAborted();
   if(this.instance){await this.instance.exit();this.instance=null;}
   const runtime=new Wllama({default:new URL('./chat-runtime/wllama.wasm',location.href).href},
    {logger:LoggerWithoutDebug,allowOffline:true});
   runtime.setCompat({wasm:new URL('./chat-runtime/wllama-compat.wasm',location.href).href});
   try{
    const options={n_ctx:3072,n_threads:crossOriginIsolated?Math.min(6,Math.max(1,(navigator.hardwareConcurrency||4)-2)):1,
     n_gpu_layers:0,jinja:true,reasoning:false,signal:controller.signal,
     progressCallback:({loaded,total})=>{
      this.send('loading',total&&loaded<total?'Загружаю Qwen · '+prettySize(loaded)+' из '+prettySize(total):'Модель загружена. Готовлю диалог…');
     }};
    if(file)await runtime.loadModel([file],options);
    else await runtime.loadModelFromUrl(coachModelSource,options);
    controller.signal.throwIfAborted();
    this.instance=runtime;
    if(!file){
     try{localStorage.setItem(coachModelPreference,'1');}catch{}
     navigator.storage?.persist?.().catch(()=>{});
    }
    this.send('ready',file?'Локальная модель подключена':'Qwen 3.5 2B · на устройстве');
    return runtime;
   }catch(error){try{await runtime.exit();}catch{}throw error;}
  })();
  this.pending=pending;
  try{return await pending;}
  catch(error){
   this.send(controller.signal.aborted?'idle':'error',controller.signal.aborted?'Загрузка остановлена.':
    'Qwen не запустилась. Можно повторить загрузку или открыть GGUF с диска.');
   throw error;
  }finally{this.pending=null;this.controller=null;}
 }
 cancelDownload(){this.controller?.abort();}

 async reply(history,question,context,signal){
  if(!this.instance)return '';
  const persona='Ты — тренер Stockfish из Vesper Gambit. Пиши по-русски живым, спокойным голосом. '+
   'Обращайся на ты. Реагируй на мысль собеседника, объясняй причину и связь ходов. '+
   'Избегай дежурных похвал, заголовков, канцелярита, эмодзи и длинных списков. Не заканчивай каждый ответ вопросом. '+
   'Если тема о жизни, поддержи разговор без выдуманной биографии. Обычно 2–5 предложений.';
  const grounding=context?'\nДля шахмат используй только проверенные данные из последнего сообщения. '+
   'Не добавляй шахматные ходы, клетки, оценки, итоги или тактические утверждения, которых нет в данных. '+
   'Если спрашивают о конкретном ходе, разберись с ним, сравни с первым вариантом и объясни последствия.':'\nЕсли пользователь обсуждает жизнь, отвечай по теме, без навязчивой связи с шахматами. '+
   'Любые расчёты конкретных позиций делает Stockfish. Сам не объявляй шахматные варианты.';
  const messages=[{role:'system',content:persona+grounding},
   ...history.slice(-6).map(({role,text})=>({role,content:text.slice(0,400)})),
   {role:'user',content:question+(context?'\n\nПроверенные данные Stockfish и доски:\n'+context:'')}];
  const response=await this.instance.createChatCompletion({messages,abortSignal:signal,temperature:context?.length?0.35:0.72,
   top_p:0.9,max_tokens:230,chat_template_kwargs:{enable_thinking:false}});
  const text=response.choices[0]?.message?.content;
  return typeof text==='string'?text.replace(/<think>[\s\S]*?<\/think>/gi,'').trim():'';
 }
}();

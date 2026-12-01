const coachArchiveKey='vesper-coach-practice-1';
let activeCoach=null;

function coachArchive(){
 try{
  const saved=JSON.parse(localStorage.getItem(coachArchiveKey)||'[]');
  return Array.isArray(saved)?saved:[];
 }catch{return [];}
}

function coachErrorKey(item){
 return item.fen.split(' ').slice(0,4).join(' ')+' '+item.played.pv[0];
}

function rememberCoachError(item,solved=false){
 const entries=coachArchive(), key=coachErrorKey(item);
 const previous=entries.find(entry=>entry.key===key);
 if(solved&&!previous)return;
 const entry={key,item,solved,updated:Date.now()};
 try{localStorage.setItem(coachArchiveKey,JSON.stringify([entry,...entries.filter(record=>record.key!==key)]));}
 catch{storageWarn=true;}
}

function openCoachPractice(){
 const records=coachArchive().sort((a,b)=>a.solved-b.solved||b.updated-a.updated);
 openDlg('Тренировка по ошибкам','<p class="help">Реши позицию заново. Начни с самого сильного ответа соперника.</p><div id="coach-archive"></div>');
 const list=$('coach-archive');
 if(!records.length){list.textContent='Позиции появятся здесь после ошибок в тренировке.';return;}
 for(const {item,solved} of records){
  const [,side,,,,number]=item.fen.split(' ');
  const topic=lessonPattern(lessonFacts(item.fen,item.played)).topic;
  const row=document.createElement('div');row.className='coach-practice-row';list.append(row);
  lessonButton(row,(solved?'Повторить · ':'')+number+(side==='w'?'. ':'… ')+item.san+' · '+topic,()=>openLesson(item,true));
 }
}

function closePositionCoach(){
 if(!activeCoach)return;
 const session=activeCoach;activeCoach=null;
 session.close();
}

function openPositionCoach(review){
 if(busy||activeCoach)return;
 openDlg('Stockfish',
  '<div id="coach-root" class="coach-room">'+
   '<section class="coach-conversation" aria-label="Чат со Stockfish">'+
    '<div class="coach-model-bar"><p id="coach-model-state" role="status"></p>'+
     '<button class="soft" id="coach-enable">Включить диалог</button>'+
     '<button class="soft" id="coach-model-file" title="Открыть файл GGUF с диска" aria-label="Открыть локальную модель GGUF">Файл модели</button>'+
     '<input type="file" id="coach-file" accept=".gguf" hidden></div>'+
    '<div class="coach-transcript" id="coach-transcript" role="log" aria-label="История разговора"></div>'+
    '<div class="coach-suggestions" id="coach-topics"></div>'+
    '<form class="coach-composer" id="coach-form"><label class="sr-only" for="coach-query">Сообщение для Stockfish</label>'+
     '<textarea id="coach-query" rows="2" placeholder="Напиши тренеру…" spellcheck="false" maxlength="800"></textarea>'+
     '<button id="coach-send" type="submit" class="primary">Отправить</button></form>'+
   '</section>'+
   '<section class="coach-position" id="coach-position" aria-label="Доска тренера">'+
    '<div class="coach-board-heading"><h3 id="coach-board-title">Текущая позиция</h3>'+
     '<button class="soft" id="coach-return" hidden>Вернуться к партии</button></div>'+
    '<div id="coach-preview"></div><p id="coach-status" class="help" role="status"></p>'+
    '<div id="coach-lines" class="lesson-actions"></div><div id="coach-evidence"></div>'+
    '<button class="soft" type="button" id="coach-deep">Глубокий расчёт</button>'+
   '</section></div>');
 const transcript=$('coach-transcript'), topics=$('coach-topics'), query=$('coach-query');
 const preview=$('coach-preview'), status=$('coach-status'), deep=$('coach-deep');
 const defaultFen=review?.fen||game.fen();
 let board=new Chess(defaultFen), puzzle=null, puzzleDone=false, selected=null, hints=0;
 let lines=review?.lines||[], forced=new Map(), lastMove=null, lastChess=false;
 let analysis=null, answering=null, history=readCoachHistory();
 if(review?.played)forced.set(review.played.pv[0],review.played);
 const session={close,pause};
 activeCoach=session;
 const unwatch=coachModel.watch(({phase,message})=>{
  $('coach-model-state').textContent=message||
   (offlineFile?'Диалог на Qwen доступен в веб-версии.':'Qwen 3.5 2B · 1,28 ГБ при первой загрузке');
  $('coach-enable').hidden=phase==='ready'||offlineFile;
  $('coach-enable').textContent=phase==='loading'?'Остановить загрузку':phase==='error'?'Повторить загрузку':'Включить диалог';
  $('coach-model-file').hidden=offlineFile;
  $('coach-model-file').disabled=phase==='loading'||!!answering;
 });
 $('coach-enable').onclick=()=>{
  if(coachModel.pending)coachModel.cancelDownload();else coachModel.load().catch(()=>{});
 };
 $('coach-model-file').onclick=()=>$('coach-file').click();
 $('coach-file').onchange=event=>{
  const file=event.target.files?.[0];
  if(file)coachModel.load(file).catch(()=>{});
  event.target.value='';
 };
 try{
  if(!offlineFile&&localStorage.getItem(coachModelPreference)==='1')coachModel.load().catch(()=>{});
 }catch{}

 function appendBubble(role,text,remember=true){
  const article=document.createElement('article');
  article.className='coach-bubble '+role;
  const label=document.createElement('span');
  label.className='coach-bubble-label';label.textContent=role==='user'?'Ты':'Stockfish';
  const message=document.createElement('p');message.textContent=text;
  article.append(label,message);transcript.append(article);
  if(remember){history=[...history,{role,text}].slice(-60);saveCoachHistory(history);}
  transcript.scrollTop=transcript.scrollHeight;
 }
 for(const message of history)appendBubble(message.role,message.text,false);
 if(!history.length)appendBubble('assistant','Садись. Можно разложить партию на ходы, а можно просто поговорить. Если хочется размяться, скажи «давай порешаем задачки» — я поставлю позицию.',false);

 function draw(){
  const interactive=puzzle&&!puzzleDone;
  preview.replaceChildren(lessonBoard(board,selected?[selected]:[],interactive?chooseSquare:null,puzzle?board.turn()==='b':flipped));
 }
 function showResult(line){
  if(line)showLessonLine(board.fen(),line,preview,puzzle?board.turn()==='b':flipped);
 }
 function showLines(){
  const list=$('coach-lines');
  list.replaceChildren();
  for(const line of lines){
   const move=lessonMoves(board.fen(),line.pv)[0];
   if(move)lessonButton(list,move.san+' · '+lessonValue(line),()=>showResult(line));
  }
 }
 function applyBoard(fen,nextPuzzle){
  board=new Chess(fen);puzzle=nextPuzzle;puzzleDone=false;selected=null;hints=0;lastMove=null;
  lines=nextPuzzle?.review?.lines||(fen===defaultFen&&review?.lines)||[];
  forced=new Map();
  const played=nextPuzzle?.review?.played||(fen===defaultFen&&review?.played);
  if(played)forced.set(played.pv[0],played);
  $('coach-board-title').textContent=puzzle?'Твоя задача':'Текущая позиция';
  $('coach-return').hidden=!puzzle;
  $('coach-lines').replaceChildren();$('coach-evidence').replaceChildren();
  status.textContent=puzzle?'Ход '+(board.turn()==='w'?'белых':'чёрных')+'. Сыграй на доске или напиши ход.':
   'Ход '+(board.turn()==='w'?'белых':'чёрных')+'.';
  deep.hidden=!!puzzle;
  draw();
 }
 function chooseSquare(square){
  if(answering||puzzleDone)return;
  const candidates=board.moves({verbose:true}).filter(move=>move.from===selected&&move.to===square);
  if(candidates.length===1){submit(candidates[0].san);return;}
  if(candidates.length>1){
   const controls=$('coach-lines');controls.replaceChildren();
   for(const move of candidates)lessonButton(controls,move.san,()=>submit(move.san));
   return;
  }
  selected=board.get(square)?.color===board.turn()&&selected!==square?square:null;
  draw();
 }
 function search(move,infinite=false,origin=board){
  const fen=origin.fen(), ply=fens.indexOf(fen);
  const position={fen,legal:origin.moves().length,command:ply>=0?enginePosition(ply):'position fen '+fen,ms:activePace().lessonMs};
  if(!position.legal)return Promise.reject(Error('В этой позиции партия уже закончена.'));
  return new Promise((resolve,reject)=>{
   let depth=0;
   const job={infinite,finish};
   analysis=job;busy='coach';render();
   function finish(error,result){
    if(analysis!==job)return;
    analysis=null;busy=null;deep.disabled=false;deep.textContent='Глубокий расчёт';render();
    if(error){status.textContent=error.name==='AbortError'?'Расчёт остановлен.':error.message;reject(error);}
    else{status.textContent='Stockfish · глубина '+result[0].depth;resolve(result);}
   }
   try{
    readLesson(position,move?.lan||null,next=>finish(null,next),error=>finish(Error(error)),{
     infinite,onStatus:text=>{if(analysis===job&&!depth)status.textContent=text;},
     onDepth:next=>{
      if(analysis!==job||!infinite)return;
      depth=next[0].depth;lines=next;showLines();status.textContent='Stockfish считает · глубина '+depth;
     }});
   }catch(error){finish(error);}
  });
 }
 function pause(){
  if(analysis){runner.cancel();analysis.finish(new DOMException('Расчёт остановлен','AbortError'));}
 }
 function close(){
  unwatch();
  answering?.abort();
  pause();
 }
 deep.onclick=async()=>{
  if(analysis?.infinite){
   if(runner.stop()){status.textContent='Завершаю расчёт…';deep.disabled=true;}
   else pause();
   return;
  }
  if(analysis||answering)return;
  deep.textContent='Остановить расчёт';
  try{lines=await search(null,true);showLines();showResult(lines[0]);}catch{}
 };
 async function getLines(){
  if(!lines.length)lines=await search(null);
  return lines;
 }
 async function compare(move){
  const existing=lines.find(line=>line.pv[0]===move.lan)||forced.get(move.lan);
  if(existing)return existing;
  const [checked]=await search(move);
  forced.set(move.lan,checked);
  return checked;
 }
 function showEvidence(evidence){
  const details=document.createElement('details'), summary=document.createElement('summary'), text=document.createElement('p');
  summary.textContent='Варианты и факты Stockfish';text.textContent=evidence.context;
  details.append(summary,text);$('coach-evidence').replaceChildren(details);
 }
 async function explain(input,evidence,prior,signal,fallback){
  if(!coachModel.instance)return fallback;
  const text=await coachModel.reply(prior,input,evidence?.context,signal).catch(()=>null);
  signal.throwIfAborted();
  if(evidence)return coachCheckProse(text,evidence.context)||fallback;
  return text&&/[а-яё]{3}/i.test(text)?text:'Диалог прервался. Попробуй отправить ещё раз.';
 }
 async function followReply(input,tokens,prior,signal){
  if(puzzle||!tokens.length||!/после|ответит|ответит ли|что дальше/i.test(input))return null;
  const first=tokens.length>1?coachMove(board,tokens[0]):lastMove;
  if(!first)return null;
  const branch=new Chess(first.after);
  const response=tokens.slice(tokens.length>1?1:0).map(token=>coachMove(branch,token)).find(Boolean);
  if(!response)return null;
  branch.move(response.lan);
  const prefix='После '+first.san+' '+response.san+' ';
  if(branch.isCheckmate())return prefix+'уже мат. Выходит, ключевой вопрос был до твоего первого хода: можно ли разрешить этот шах?';
  if(!branch.moves().length)return prefix+'пат. Здесь больше нечего рассчитывать.';
  const [line]=await search(null,false,branch);
  const evidence=coachChessEvidence(branch.fen(),line);
  evidence.context=prefix+'снова ход '+(branch.turn()==='w'?'белых':'чёрных')+'. '+evidence.context;
  showLessonLine(branch.fen(),line,preview,flipped);
  $('coach-lines').replaceChildren();showEvidence(evidence);
  return explain(input,evidence,prior,signal,prefix+'я бы посчитал дальше так. '+coachBoardMessage(evidence,input));
 }
 async function respond(input,prior,signal){
  const intent=coachIntent(input,puzzle,lastChess);
  if(intent==='puzzle'){
   const next=coachPickPuzzle(input,puzzle);
   applyBoard(next.fen,next);
   if(matchMedia('(max-width:760px)').matches)$('coach-position').scrollIntoView({block:'nearest'});
   return next.prompt;
  }
  if(intent==='board'){applyBoard(defaultFen,null);return 'Вернулись к позиции из партии. Что здесь хочется проверить?';}
  if(intent==='hint'){
   hints++;
   if(hints===1)return puzzle.hint;
   const [best]=await getLines(), from=best.pv[0].slice(0,2);
   if(!puzzleDone){selected=from;draw();}
   return 'Посмотри на фигуру на '+from+'. Представь, чем соперник ответит на ход этой фигурой.';
  }
  const tokens=coachNotation(input);
  const proposed=coachMove(board,input)||tokens.map(token=>coachMove(board,token)).find(Boolean);
  if(intent==='talk'&&!proposed){
   lastChess=false;
   if(coachModel.pending)return 'Qwen ещё загружается. Пока можем порешать задачу или проверить ход.';
   return explain(input,null,prior,signal,
    'Для свободного разговора включи диалог над чатом. Шахматы уже на месте — можем разобрать позицию или порешать задачу.');
  }
  lastChess=true;
  if(puzzle&&!puzzleDone&&!proposed&&intent!=='solution')return 'Сначала твоя очередь придумать ход. Могу дать намёк или показать решение по твоей просьбе.';
  if(board.isCheckmate())return 'Здесь уже мат. Открой предыдущий ход или попроси новую задачу.';
  if(!board.moves().length)return 'У стороны хода больше нет легальных ходов. Можем разобрать другую позицию.';
  const followup=await followReply(input,tokens,prior,signal);
  if(followup)return followup;
  const [best]=await getLines();
  const candidate=proposed||(!puzzle&&/почему|объясни|поподробнее/i.test(input)?lastMove:null);
  const played=candidate?await compare(candidate):null;
  if(puzzle&&!puzzleDone&&played&&!coachPuzzleCorrect(best,played)){
   const facts=lessonFacts(board.fen(),played);
   selected=null;draw();$('coach-lines').replaceChildren();
   return 'Я проверил '+candidate.san+'. '+(facts.steps[1]?coachStep(facts.steps[1])+' ':'')+
    'Попробуй ещё раз. '+puzzle.hint;
  }
  if(puzzle&&!puzzleDone){
   puzzleDone=true;deep.hidden=false;
   if(played){
    $('coach-board-title').textContent='Задача решена';
    coachSavePuzzle(puzzle.id);if(puzzle.review)rememberCoachError(puzzle.review,true);
   }else $('coach-board-title').textContent='Решение задачи';
  }
  const evidence=coachChessEvidence(board.fen(),best,played);
  lastMove=candidate||evidence.bestFacts.moves[0];
  showLines();showResult(played||best);showEvidence(evidence);
  const fallback=(puzzle&&played?'Подходит. ':'')+coachBoardMessage(evidence,input);
  return explain(input,evidence,prior,signal,fallback);
 }
 async function submit(raw){
  const input=raw.trim();
  if(!input||answering)return;
  if(analysis?.infinite)pause();
  const controller=new AbortController(), prior=history;
  answering=controller;query.value='';$('coach-send').disabled=true;$('coach-model-file').disabled=true;
  appendBubble('user',input);
  const pending=document.createElement('p');pending.className='coach-thinking';pending.textContent='Stockfish отвечает…';
  transcript.append(pending);transcript.scrollTop=transcript.scrollHeight;
  try{
   const answer=await respond(input,prior,controller.signal);
   if(activeCoach===session&&!controller.signal.aborted)appendBubble('assistant',answer);
  }catch(error){
   if(activeCoach===session&&error.name!=='AbortError')appendBubble('assistant','Я прервал разбор. '+error.message+' Попробуй ещё раз.');
  }finally{
   pending.remove();
   if(activeCoach===session){
    answering=null;$('coach-send').disabled=false;$('coach-model-file').disabled=coachModel.state.phase==='loading';
    transcript.scrollTop=transcript.scrollHeight;
   }
  }
 }
 $('coach-return').onclick=()=>submit('Вернись к партии');
 $('coach-form').onsubmit=event=>{event.preventDefault();submit(query.value);};
 query.onkeydown=event=>{
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();submit(query.value);}
 };
 for(const prompt of ['Давай порешаем задачки','Что ты видишь в позиции?','Дай задачу по моим ошибкам']){
  lessonButton(topics,prompt,()=>submit(prompt));
 }
 applyBoard(defaultFen,null);
}

const coachHistoryKey='vesper-coach-chat-1';
function readCoachHistory(){
 try{
  const saved=JSON.parse(localStorage.getItem(coachHistoryKey)||'[]');
  return Array.isArray(saved)?saved.filter(item=>item&&['assistant','user'].includes(item.role)&&typeof item.text==='string').slice(-60):[];
 }catch{return [];}
}
function saveCoachHistory(history){
 try{localStorage.setItem(coachHistoryKey,JSON.stringify(history));}catch{}
}

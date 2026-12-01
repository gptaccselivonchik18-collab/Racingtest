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
 activeCoach=null;
 if(busy==='coach'){runner.cancel();busy=null;render();}
}

function openPositionCoach(review){
 if(busy)return;
 const fen=review?.fen||game.fen(), board=new Chess(fen);
 const legal=board.moves({verbose:true});
 if(!legal.length)return;
 const ply=fens.indexOf(fen);
 const position={fen,legal:legal.length,command:ply>=0?enginePosition(ply):'position fen '+fen,ms:activePace().lessonMs};
 openDlg('Спросить тренера',
  '<p id="coach-status" class="help" role="status"></p><div id="coach-controls" class="lesson-actions">'+
  '<button class="soft" type="button" id="coach-deep">Углублять без таймера</button></div>'+
  '<form class="coach-question" id="coach-form"><label class="field">Вопрос или ход'+
  '<input id="coach-query" placeholder="Например, почему не Кf3?" autocomplete="off" spellcheck="false" maxlength="160"></label>'+
  '<button class="primary" type="submit">Спросить</button></form>'+
  '<div class="lesson-actions" id="coach-topics"></div><p id="coach-answer" role="status"></p>'+
  '<div class="lesson-actions" id="coach-lines"></div><div id="coach-preview"></div>');
 const session={}, status=$('coach-status'), answer=$('coach-answer'), deep=$('coach-deep');
 const form=$('coach-form'), query=$('coach-query'), topics=$('coach-topics');
 const linesNode=$('coach-lines'), preview=$('coach-preview');
 const forced=new Map();
 let lines=review?.lines||[], mode=null, shownDepth=0, stopping=false;
 if(review?.played)forced.set(review.played.pv[0],review.played);
 activeCoach=session;
 const showLine=line=>showLessonLine(fen,line,preview);
 function showResults(next){
  lines=next;
  linesNode.replaceChildren();
  for(const [index,line] of next.entries()){
   const first=legal.find(move=>move.lan===line.pv[0]);
   if(first)lessonButton(linesNode,(index===0?'Первый · ':'')+first.san+' · '+lessonValue(line),()=>showLine(line));
  }
 }
 function finish(message){
  mode=null;stopping=false;busy=null;status.textContent=message;
  deep.disabled=false;deep.textContent='Углублять без таймера';render();
 }
 function startSearch(nextMode,move,after){
  if(activeCoach!==session||mode)return;
  mode=nextMode;busy='coach';stopping=false;shownDepth=0;
  deep.disabled=mode!=='deep';deep.textContent=mode==='deep'?'Остановить расчёт':'Углублять без таймера';
  render();
  const fail=message=>{if(activeCoach===session)finish(message);};
  readLesson(position,move?.lan||null,next=>{
   if(activeCoach!==session)return;
   if(!move){showResults(next);showLine(next[0]);}
   finish('Глубина '+next[0].depth+'. Расчёт завершён.');
   after?.(next);
  },fail,{infinite:mode==='deep',onStatus:message=>{if(!shownDepth)status.textContent=message;},
   onDepth:next=>{
    if(mode!=='deep'||stopping)return;
    shownDepth=next[0].depth;
    status.textContent='Глубина '+shownDepth+'. Stockfish продолжает расчёт.';
    showResults(next);
    if(!preview.childNodes.length)showLine(next[0]);
   }});
 }
 deep.onclick=()=>{
  if(mode==='deep'){
   stopping=true;
   if(runner.stop()){status.textContent='Завершаю расчёт…';deep.disabled=true;}
   else{runner.cancel();finish(shownDepth?'Расчёт остановлен.':'Расчёт остановлен до первого варианта.');}
  }else if(!mode)startSearch('deep');
 };
 function respond(input){
  if(!lines.length){
   if(mode){answer.textContent='Дождись первого рассчитанного варианта.';return;}
   startSearch('position',null,()=>respond(input));return;
  }
  const best=lines[0], bestFacts=lessonFacts(fen,best);
  const tokens=input.match(/(?:[a-h][1-8][–—−→ -]?[a-h][1-8][qrbn]?|(?:Кр|[KQRBNКСЛФ])?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBNФЛСК])?|[0OО][-–][0OО](?:[-–][0OО])?)[+#]?/giu)||[];
  const candidate=coachMove(board,input)||tokens.map(token=>coachMove(board,token)).find(Boolean);
  if(candidate){
   const explain=line=>{
    const facts=lessonFacts(fen,line);
    answer.textContent=coachComparison(bestFacts,facts);
    showLine(line);
   };
   const known=lines.find(line=>line.pv[0]===candidate.lan)||forced.get(candidate.lan);
   if(known){explain(known);return;}
   if(mode){answer.textContent='Останови текущий расчёт, чтобы отдельно проверить '+candidate.san+'.';return;}
   answer.textContent='Проверяю '+candidate.san+' и сильнейший ответ соперника.';
   startSearch('candidate',candidate,next=>{forced.set(candidate.lan,next[0]);explain(next[0]);});
   return;
  }
  answer.textContent=coachQuestion(bestFacts,input)||
   'Спроси про идею, опасный ответ или оценку. Для сравнения введи конкретный ход в нотации, например e2e4 или Кf3.';
  showLine(best);
 }
 form.onsubmit=event=>{event.preventDefault();const input=query.value.trim();if(input)respond(input);};
 for(const question of ['В чём идея?','Чем ответит соперник?','Что значит оценка?']){
  lessonButton(topics,question,()=>respond(question));
 }
 if(lines.length){showResults(lines);showLine(lines[0]);status.textContent='Глубина '+lines[0].depth+'.';}
 else startSearch('position');
 session.pause=()=>{
  if(mode){runner.cancel();finish('Расчёт приостановлен. Можно продолжить в этой вкладке.');}
 };
}

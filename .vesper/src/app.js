const $=id=>document.getElementById(id);
const icons={sliders:'M4 7h5m5 0h6M4 17h10m4 0h2M10 4v6m6 4v6',plus:'M12 5v14M5 12h14',undo:'M8 6 3 11l5 5M4 11h10a6 6 0 0 1 6 6v1',flip:'M4 9a8 8 0 0 1 13-4l3 3m0-5v5h-5M20 15a8 8 0 0 1-13 4l-3-3m0 5v-5h5',spark:'m12 2 2.4 6.9L21 12l-6.6 2.7L12 22l-2.4-7.3L3 12l6.6-3.1Z',pulse:'M2 13h4l3-7 4 13 3-9 2 3h4',book:'M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a3 3 0 0 0-2 1 3 3 0 0 0-2-1H4zM12 5v14',first:'M5 5v14m12-14-7 7 7 7',last:'M19 5v14M7 5l7 7-7 7',back:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',cpu:'M6 6h12v12H6zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9z',user:'M12 12a4 4 0 1 0-.01 0M4 21a8 8 0 0 1 16 0',x:'m6 6 12 12M18 6 6 18'};
const icon=name=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon));
const names={p:'пешка',n:'конь',b:'слон',r:'ладья',q:'ферзь',k:'король'};
const enNames={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
const pieceSvg=(color,type)=>'<svg class="piece" viewBox="0 0 45 45" aria-hidden="true"><use href="#'+(color==='w'?'white':'black')+'-'+enNames[type]+'"/></svg>';
const START=new Chess().fen(), storageKey='vesper-game-1';
const defaultCfg={human:'w',mode:'training',net:'full',threads:Math.min(4,navigator.hardwareConcurrency||1),hash:32,variations:3,preset:1};
let cfg={...defaultCfg}, start=START, moves=[], cursor=0, flipped=false, conclusion='', game=new Chess(), keys=[], sans=[], fens=[];
let selected=null,hintSquares=[],busy=null,retryKind=null,notice='',claimIntent=false,fullDead=null;
let offlinePreparation;
const runner=new LocalEngine(), deadCache=new Map();let displayed={};
let lessonReport=null, lessonCache=null, lessonRetry=null, lessonHint=0, lessonMiss=null, lessons=[];
const training = () => cfg.mode==='training';
const onTrainingTurn = () => training()&&cursor===moves.length&&game.turn()===cfg.human&&!result();
function resetLesson(){
 lessonReport=null;lessonCache=null;lessonRetry=null;lessonHint=0;lessonMiss=null;
}

function readLesson(position, searchMove, done, failed, {infinite=false,onDepth,onStatus}={}){
 const depths=new Map(), variations=searchMove?1:Math.min(position.legal,cfg.variations);
 const legal=new Set(new Chess(position.fen).moves({verbose:true}).map(move=>move.lan));
 const status=message=>{$('engineState').textContent=message;onStatus?.(message);};
 const snapshot=entries=>[...entries.values()].sort((a,b)=>a.rank-b.rank);
 let shown=0;
 runner.run({kind:kind(),hash:cfg.hash,threads:cfg.threads,pv:variations,
  position:position.command,ms:position.ms,searchMove,infinite,wdl:true,
  progress:(n,total)=>status('Загрузка Stockfish · '+prettySize(n)+' из '+prettySize(total)),
  status:()=>status('Stockfish проверяет варианты…'),
  info:text=>{
   const line=lessonLine(text);
   if(!line||!legal.has(line.pv[0])||(searchMove&&line.pv[0]!==searchMove))return;
   if(!depths.has(line.depth))depths.set(line.depth,new Map());
   const entries=depths.get(line.depth);
   entries.set(line.rank,line);
   if(entries.size===variations&&line.depth>shown){
    shown=line.depth;
    for(const depth of depths.keys())if(depth<shown-4)depths.delete(depth);
    onDepth?.(snapshot(entries));
   }
  },
  fail:failed,
  done:uci=>{
   const results=[...depths.entries()].sort(([a],[b])=>b-a).map(([,entries])=>snapshot(entries));
   const latest=results.find(lines=>lines.length===variations&&lines[0].pv[0]===uci)
    ||results.find(lines=>lines[0].pv[0]===uci)
    ||results.find(lines=>lines.length===variations);
   if(!latest){failed('Stockfish не вернул полную оценку. Повтори проверку.');return;}
   done(latest);
  }
 });
}
function getLesson(done,retry){
 const fen=game.fen();
 if(lessonCache?.fen===fen&&lessonCache.lines){done(lessonCache);return;}
 const position={fen,command:enginePosition(),legal:game.moves().length,ms:activePace().lessonMs};
 readLesson(position,null,lines=>{
  lessonCache={...position,lines};
  done(lessonCache);
 },message=>lessonFailed(message,retry));
}
function lessonFailed(message,retry){
 busy=null;retryKind='lesson';lessonRetry=retry;notice=message;render();
}
function assessMove(move){
 busy='lesson';retryKind=null;notice='';selected=null;hintSquares=[];render();
 const retry=()=>assessMove(move);
 getLesson(position=>{
  const candidate=position.lines.find(line=>line.pv[0]===move.lan);
  if(candidate)review(position,candidate);
  else readLesson(position,move.lan,lines=>review(position,lines[0]),message=>lessonFailed(message,retry));
 },retry);
 function review(position,played){
  const best=position.lines[0], grade=lessonGrade(best,played);
  const review={fen:position.fen,grade,san:move.san,played,lines:position.lines};
  busy=null;
  if(majorError(grade)){
   lessonReport=review;lessonMiss=review;lessonHint=0;rememberCoachError(review);render();
  }else acceptLesson(review);
 }
}
function acceptLesson(review){
 lessons[cursor]={...review,missed:lessonMiss&&lessonMiss!==review?lessonMiss:null};
 finishMove(review.played.pv[0]);
}
function revealLessonHint(){
 if(busy||!onTrainingTurn())return;
 busy='lesson';retryKind=null;notice='';render();
 getLesson(({fen,lines})=>{
  busy=null;
  const best=lines[0], from=best.pv[0].slice(0,2), to=best.pv[0].slice(2,4);
  lessonHint=Math.min(3,lessonHint+1);
  const move=lessonMoves(fen,best.pv)[0];
  notice=lessonHint===1?'Идея · '+lessonPattern(lessonFacts(fen,best),true).idea:
   lessonHint===2?'Посмотри на фигуру на '+from+'.':'Вариант Stockfish · '+move.san+' ('+from+' → '+to+').';
  hintSquares=lessonHint===2?[from]:lessonHint===3?[from,to]:[];
  render();
 },revealLessonHint);
}
function lessonButton(parent,label,action,className='soft'){
 const btn=document.createElement('button');
 btn.type='button';btn.className=className;btn.textContent=label;btn.onclick=action;parent.append(btn);
}
function renderLesson(){
 const panel=$('lesson-panel');
 panel.hidden=!training();
 if(panel.hidden)return;
 const title=$('lesson-title'), note=$('lesson-note'), actions=$('lesson-actions');
 actions.replaceChildren();
 const played=cursor===moves.length?lessons.slice(0,cursor).reverse().find(Boolean):lessons[cursor-1];
 const item=lessonReport||played;
 const mistakes=lessons.flatMap((entry,ply)=>entry&&(entry.missed||majorError(entry.grade))
  ?[{ply,item:entry.missed||entry}]:[]);
 $('lesson-stats').textContent='Разобрано '+lessons.filter(Boolean).length+' · ошибок '+mistakes.length;
 panel.dataset.grade=item?.grade||'';
 if(busy==='lesson'){
  title.textContent='Stockfish сравнивает ходы';
  note.textContent='Смотрит продолжения после лучших ответов соперника.';return;
 }
 if(!item){
  title.textContent='Сначала найди свой ход';
  note.textContent='Проверь шахи и взятия обеих сторон. Перед ходом назови себе лучший ответ соперника.';
 }else{
  title.textContent=lessonGrades[item.grade]+' · '+item.san;
  const review=lessonReport||played?.missed||item;
  const facts=lessonFacts(item.fen,item.played);
  note.textContent=lessonReport?'Ход пока не сыгран. '+lessonReply(facts)+' Попробуй другой ход.':
   item.grade==='best'?lessonPattern(facts).idea:lessonReply(facts);
  if(lessonReport){
   if(lessonHint<3)lessonButton(actions,['Дай идею','Покажи фигуру','Покажи ход'][lessonHint],revealLessonHint,'primary');
   lessonButton(actions,'Сыграть мой ход',()=>acceptLesson(item));
  }
  lessonButton(actions,'Разобрать варианты',()=>openLesson(review));
 }
 if(mistakes.length)lessonButton(actions,'Ошибки партии',()=>{
  openDlg('Ошибки партии','<p class="help">Открой позицию и попробуй решить её ещё раз.</p><div id="lesson-index" class="lesson-actions"></div>');
  for(const entry of mistakes){
   const [,side,,,,number]=entry.item.fen.split(' ');
   lessonButton($('lesson-index'),number+(side==='w'?'. ':'… ')+entry.item.san,()=>openLesson(entry.item,true));
  }
 });
 if(coachArchive().length)lessonButton(actions,'Повторить ошибки',openCoachPractice);
}
function openLesson(item, exercise=false){
 openDlg(exercise?'Повтор позиции':'Разбор Stockfish',
  '<div id="lesson-body"></div><div class="lesson-actions" id="lesson-choices"></div>');
 const body=$('lesson-body'), choices=$('lesson-choices');
 if(exercise){startLessonExercise(item,body,choices);return;}
 showLessonReview(item,body,choices);
}
function showLessonReview(item,body,choices){
 choices.replaceChildren();body.replaceChildren();
 const all=[...item.lines];
 if(!all.some(line=>line.pv[0]===item.played.pv[0]))all.push(item.played);
 const heading=document.createElement('p');
 heading.textContent=coachComparison(lessonFacts(item.fen,item.lines[0]),lessonFacts(item.fen,item.played));
 body.append(heading);
 const preview=document.createElement('div');body.append(preview);
 for(const [index,line] of all.entries()){
  const move=lessonMoves(item.fen,line.pv)[0];
  if(!move)continue;
  const label=(index===0?'Лучший · ':'')+(line.pv[0]===item.played.pv[0]?'Твой · ':'')+move.san+' · '+lessonValue(line);
  lessonButton(choices,label,()=>showLessonLine(item.fen,line,preview));
 }
 if(item.played.pv.length>1)lessonButton(choices,'Проверь расчёт ответа',()=>{
  startLessonExercise(item,body,choices,true);
 });
 lessonButton(choices,'Спросить об этой позиции',()=>openPositionCoach(item));
 showLessonLine(item.fen,all[0],preview);
}
function lessonBoard(position,focus,onSquare,orientation=flipped){
 const element=document.createElement('div');
 element.className='lesson-board';
 const files=orientation?'hgfedcba':'abcdefgh',ranks=orientation?'12345678':'87654321';
 for(const [y,rank] of [...ranks].entries())for(const [x,file] of [...files].entries()){
  const square=file+rank,piece=position.get(square);
  const cell=document.createElement(onSquare?'button':'span');
  if(onSquare){cell.type='button';cell.dataset.sq=square;cell.setAttribute('aria-label',square+(piece?' '+names[piece.type]:''));cell.onclick=()=>onSquare(square);}
  cell.className='lesson-square '+((x+y)%2?'dark':'light')+(focus.includes(square)?' focus':'');
  if(piece)cell.innerHTML=pieceSvg(piece.color,piece.type);
  if(x===0||y===7){
   const coord=document.createElement('small');coord.textContent=y===7?square:rank;cell.append(coord);
  }
  element.append(cell);
 }
 return element;
}
function showLessonLine(fen,line,container,orientation=flipped){
 const facts=lessonFacts(fen,line),sequence=facts.moves;
 const board=new Chess(fen);
 const label=document.createElement('p');
 const moves=document.createElement('div');moves.className='lesson-actions';
 const preview=document.createElement('div');
 function show(ply){
  const position=new Chess(fen);
  for(const move of sequence.slice(0,ply))position.move(move.lan);
  const last=sequence[ply-1];
  preview.replaceChildren(lessonBoard(position,last?[last.from,last.to]:[],null,orientation));
  const threat=sequence[ply];
  const pattern=lessonPattern(facts);
  label.textContent=ply===0?pattern.topic+' · '+pattern.idea:
   coachStep(facts.steps[ply-1])+(threat?' В расчёте следует '+threat.san+'.':'');
  for(const [index,button] of [...moves.children].entries())button.setAttribute('aria-pressed',String(index===ply));
 }
 lessonButton(moves,'Позиция',()=>show(0));
 for(const [index,move] of sequence.entries()){
  const number=board.fen().split(' ')[5],white=board.turn()==='w';
  lessonButton(moves,number+(white?'. ':'… ')+move.san,()=>show(index+1));
  board.move(move.lan);
 }
 container.replaceChildren(preview,label,moves);show(0);
}
function startLessonExercise(item,body,choices,reply=false){
 body.replaceChildren();choices.replaceChildren();
 const board=new Chess(item.fen);
 if(reply)board.move(item.played.pv[0]);
 const status=document.createElement('p');
 status.textContent=reply?'Как бы ты ответил на '+item.san+' за соперника? Сделай ход на доске.':'Найди один из сильных ходов и сделай его на доске.';
 const field=document.createElement('input');
 field.type='text';field.placeholder='e2e4 или e4';field.setAttribute('aria-label','Твой ход');
 field.autocomplete='off';field.spellcheck=false;field.autocapitalize='off';
 const practice=document.createElement('div');
 body.append(status,practice,field);
 let selected=null;
 const legal=board.moves({verbose:true});
 function draw(){
  practice.replaceChildren(lessonBoard(board,selected?[selected]:[],square=>{
   const options=legal.filter(move=>move.from===selected&&move.to===square);
   if(options.length===1){field.value=options[0].lan;check();return;}
   if(options.length>1){
    field.value=selected+square;field.focus();
    status.textContent='Допиши фигуру превращения: q, r, b или n.';
    return;
   }
   selected=board.get(square)?.color===board.turn()?square:null;draw();
  }));
 }
 const expected=reply?[item.played.pv[1]]:item.lines.filter(line=>!majorError(lessonGrade(item.lines[0],line))).map(line=>line.pv[0]);
 const check=()=>{
  const text=field.value.trim();
  const move=coachMove(board,text);
  if(!move){status.textContent='Укажи допустимый ход в этой позиции.';return;}
  if(!expected.includes(move.lan)){
   status.textContent=reply?'Stockfish нашёл более сильный ответ. Проверь шахи, взятия и прямые угрозы.':
    'Этот ход не входит в сильные варианты разбора. Сравни сильнейшие ответы соперника.';return;
  }
  showLessonReview(item,body,choices);
  if(!reply){rememberCoachError(item,true);render();}
  const success=document.createElement('p');success.textContent='Верно · '+move.san;body.prepend(success);
 };
 draw();
 field.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();check();}};
 lessonButton(choices,'Проверить',check,'primary');
 lessonButton(choices,'Показать разбор',()=>showLessonReview(item,body,choices));
}

const posKey=g=>g.fen().split(' ').slice(0,4).join(' ');
const colorName=c=>c==='w'?'Белые':'Чёрные';
const plural=(n,a,b,c)=>n%10===1&&n%100!==11?a:n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?b:c;
function restore(){
 try {
  const s=JSON.parse(localStorage.getItem(storageKey)||'null');if(!s)return;
  const replay=new Chess(s.start);for(const m of s.moves) replay.move(m);
  start=s.start;moves=s.moves;cfg={...defaultCfg,...s.cfg};flipped=!!s.flipped;conclusion=s.conclusion||'';
  delete cfg.seconds;
  cfg.preset=paceIndex(cfg.preset);
  if(s.clock?.flagged||/(?:^Время вышло|^Ничья · время вышло)/i.test(conclusion))conclusion='';
  lessons=Array.isArray(s.lessons)?s.lessons.slice(0,moves.length):[];
  cursor=Math.max(0,Math.min(moves.length,Number.isInteger(s.cursor)?s.cursor:moves.length));
 }catch{start=START;moves=[];cursor=0;cfg={...defaultCfg};conclusion='';lessons=[];}
}
let storageWarn=false;
function save(){try{localStorage.setItem(storageKey,JSON.stringify({start,moves,cursor,cfg,flipped,conclusion,lessons}));}catch{storageWarn=true;}}
function reindex(){
 const b=new Chess(start); keys=[posKey(b)];sans=[];fens=[b.fen()];
 for(const m of moves){sans.push(b.move(m).san);keys.push(posKey(b));fens.push(b.fen());}
 game=new Chess(fens[cursor]);
}
function fenDead(fen){
 if(!fullDead)return false;
 if(deadCache.has(fen))return deadCache.get(fen);
 const bytes=new TextEncoder().encode(fen);
 new Uint8Array(fullDead.memory.buffer,fullDead.input(),bytes.length).set(bytes);
 const dead=Boolean(fullDead.dead(bytes.length));deadCache.set(fen,dead);return dead;
}
function result(){
 if(game.isCheckmate()) return 'Мат. '+(game.turn()==='w'?'Чёрные победили':'Белые победили');
 if(game.isStalemate())return 'Ничья · пат';
 if(game.isInsufficientMaterial()||fenDead(game.fen()))return 'Ничья · мёртвая позиция';
 if(keys.slice(0,cursor+1).filter(k=>k===keys[cursor]).length>=5)return 'Ничья · пятикратное повторение';
 if(Number(fens[cursor].split(' ')[4])>=150)return 'Ничья · 75 ходов';
 return cursor===moves.length?conclusion:'';
}
function claimReason(b=game, intended=false){
 const count=keys.slice(0,cursor+1).filter(k=>k===posKey(b)).length+(intended?1:0);
 if(count>=3)return 'троекратное повторение';
 if(Number(b.fen().split(' ')[4])>=100)return '50 ходов';
 return '';
}
function prefixClaims(){return Number(game.fen().split(' ')[4])>=99||new Set(keys.slice(0,cursor+1)).size<cursor+1;}
function canClaimNext(){if(!prefixClaims())return false;for(const m of game.moves({verbose:true})){game.move(m.lan);const reason=claimReason(game,true);game.undo();if(reason)return true;}return false;}
function resetAnalysis(){
 displayed={};hintSquares=[];$('score').textContent='—';$('fill').style.width='50%';
 $('lines').textContent='Посмотрите лучшие продолжения в этой позиции.';$('depth').textContent='Глубина —';$('speed').textContent='— узлов/с';
}
function invalidate(){runner.cancel();busy=null;retryKind=null;claimIntent=false;notice='';selected=null;resetLesson();resetAnalysis();}
function drawBoard(){
 const files=flipped?'hgfedcba':'abcdefgh', ranks=flipped?'12345678':'87654321';
 const possible=selected?game.moves({square:selected,verbose:true}):[];
 const previous=cursor?moves[cursor-1]:'',check=game.isCheck();const fragment=document.createDocumentFragment();
 for(let y=0;y<8;y++)for(let x=0;x<8;x++){
  const square=files[x]+ranks[y],p=game.get(square),btn=document.createElement('button');
  btn.className='sq '+((x+y)%2?'dark':'light');btn.dataset.sq=square;
  btn.setAttribute('aria-label',square+(p?' '+colorName(p.color)+' '+names[p.type]:''));
  if([previous.slice(0,2),previous.slice(2,4)].includes(square))btn.classList.add('past');
  if(selected===square)btn.classList.add('sel');
  if(hintSquares.includes(square))btn.classList.add('hinted');
  if(check&&p?.type==='k'&&p.color===game.turn())btn.classList.add('check');
  btn.innerHTML=(p?pieceSvg(p.color,p.type):'')+(x===0?'<span class="coord rank">'+ranks[y]+'</span>':'')+(y===7?'<span class="coord file">'+files[x]+'</span>':'');
  if(possible.some(m=>m.to===square))btn.insertAdjacentHTML('beforeend','<span class="dot '+(p?'capture':'')+'"></span>');
  fragment.append(btn);
 }
 $('board').replaceChildren(fragment);
}
function displayPlayer(id,col,outcome){
 const human=cfg.mode==='study'||cfg.human===col, turn=col===game.turn();
 const userTitle=cfg.mode==='study'?colorName(col):human?'Вы':'Stockfish 19';
 const label=outcome?'Конец партии':!turn?'':cursor!==moves.length?'Ход позиции':busy==='move'?'Думает…':'Ход '+(col==='w'?'белых':'чёрных');
 $(id).innerHTML='<span class="avatar">'+icon(human?'user':'cpu')+'</span><span class="person"><strong>'+userTitle+'</strong><small>'+(cfg.mode==='study'?'Разбор':colorName(col))+'</small></span>'+(label?'<span class="tag '+(turn&&!outcome?'active':'')+'">'+label+'</span>':'');
}
function drawHistory(){
 const history=$('history');history.replaceChildren();let row=null;
 for(let i=0;i<sans.length;i++){
  const [,side,,,,num]=fens[i].split(' ');
  if(side==='w'||!row){row=document.createElement('div');row.className='moveline';const n=document.createElement('span');n.textContent=num+(side==='b'?'…':'.');row.append(n);if(side==='b')row.append(document.createElement('i'));history.append(row);}
  const b=document.createElement('button');b.textContent=sans[i];b.dataset.ply=i+1;if(cursor===i+1)b.className='current';row.append(b);
 }
 if(!sans.length)history.innerHTML='<p class="empty">Первый ход появится здесь.</p>';
 $('count').textContent=moves.length+' '+plural(moves.length,'полуход','полухода','полуходов');
 $('cursor').textContent=cursor===0?'Начало':cursor+' / '+moves.length;
 $('first').disabled=$('prev').disabled=!cursor;$('last').disabled=$('next').disabled=cursor===moves.length;
 const cur=history.querySelector('.current');if(cur)history.scrollTop=Math.max(0,cur.parentElement.offsetTop-history.offsetTop-history.clientHeight/2);
}
function kind(){return cfg.net==='lite'?'lite':sharedThreads&&cfg.threads>1?'multi':'full';}
function kindLabel(){return 'Stockfish 19 '+(cfg.net==='lite'?'Lite':'Full');}
function activePace(){return paceModes[cfg.preset];}
function mountPace(){
 $('pace-preference').innerHTML=paceSlider('page-pace',cfg.preset,'Темп мышления');
 connectPaceSlider('page-pace',i=>{cfg.preset=i;if(!lessonReport&&!busy)lessonCache=null;save();if(!busy)render();});
}
function render(){
 const outcome=result(),live=cursor===moves.length;
 $('modeName').textContent=training()?'ТРЕНИРОВКА СО STOCKFISH':cfg.mode==='study'?'РАЗБОР ЗА ОБЕ СТОРОНЫ':'ПАРТИЯ С ДВИЖКОМ';
 displayPlayer('ptop',flipped?'w':'b',outcome);displayPlayer('pbottom',flipped?'b':'w',outcome);
 drawBoard();drawHistory();renderLesson();
 $('engineName').textContent=kindLabel()+' · '+(kind()==='multi'?cfg.threads:1)+' '+plural(kind()==='multi'?cfg.threads:1,'поток','потока','потоков');
 if(!busy&&!retryKind){
  const pace=activePace();
  $('engineState').textContent='Хеш '+cfg.hash+' МБ · '+pace.name;
 }
 $('retry').hidden=!retryKind;
 $('message').textContent=notice||outcome||(!live?'Просмотр истории. Вернитесь к последнему ходу, чтобы играть.':game.isCheck()?'Шах. Защитите короля.':storageWarn?'Хранилище недоступно. Сохраните PGN перед закрытием.':'');
 $('undo').disabled=!moves.length&&!conclusion;
 $('hint').disabled=!!outcome||!!busy||(live&&cfg.mode!=='study'&&cfg.human!==game.turn());
 $('position-coach').disabled=!!busy;
 $('analyze').disabled=!!outcome||busy==='move'||busy==='lesson';
 $('analyze').querySelector('span').textContent=busy?'Остановить разбор':'Разобрать позицию';
 $('claim').hidden=!!outcome||busy==='lesson'||!live||(cfg.mode!=='study'&&game.turn()!==cfg.human)||!prefixClaims()||(!claimReason()&&!canClaimNext());
}
function finishMove(uci){
 const m=game.move(uci);resetLesson();moves.push(m.lan);cursor=moves.length;sans.push(m.san);keys.push(posKey(game));fens.push(game.fen());conclusion='';selected=null;hintSquares=[];claimIntent=false;notice='';retryKind=null;
 resetAnalysis();save();render();scheduleMove();
}
function maybeMove(m){
 if(claimIntent){game.move(m.lan);const reason=claimReason(game,true);game.undo();
  if(!reason){notice='Этот ход не даёт права на ничью. Выберите другой ход или отмените заявление.';selected=null;render();return;}
  conclusion='Ничья · '+reason+' (заявлен '+m.san+')';resetLesson();claimIntent=false;notice='';save();render();return;
 }
 if(busy)invalidate();
 if(onTrainingTurn())assessMove(m);else finishMove(m.lan);
}
function squareClick(s){
 if(cursor!==moves.length||result()||busy==='lesson'||busy==='move'||(cfg.mode!=='study'&&game.turn()!==cfg.human))return;
 if(selected){const list=game.moves({square:selected,verbose:true}).filter(m=>m.to===s);
  if(list.length>1){openDlg('Превращение пешки','<div class="choice">'+list.map(m=>'<button data-prom="'+m.promotion+'" aria-label="'+names[m.promotion]+'">'+pieceSvg(game.turn(),m.promotion)+'</button>').join('')+'</div>');$('dlg').onclick=e=>{const p=e.target.closest('[data-prom]');if(p){closeDlg();maybeMove(list.find(m=>m.promotion===p.dataset.prom));}};return;}
  if(list.length){maybeMove(list[0]);return;}
 }
 const p=game.get(s);selected=p?.color===game.turn()&&selected!==s?s:null;drawBoard();
}
function showPV(line,side){
 const depth=line.match(/\bdepth (\d+)/),score=line.match(/\bscore (cp|mate) (-?\d+)/),pv=line.match(/\bpv (.+)$/);
 if(!score||!pv||!depth)return;const idx=+(line.match(/\bmultipv (\d+)/)?.[1]||1);
 const value=Number(score[2])*(side==='w'?1:-1),isMate=score[1]==='mate';
 const fmt=isMate?'M'+(value>0?'+':'')+value:(value>0?'+':'')+(value/100).toFixed(2);
 const b=new Chess(fens[cursor]),seq=[];
 for(const m of pv[1].split(' ').slice(0,8)){
  try{const [,side,,,,num]=b.fen().split(' ');const move=b.move(m);seq.push((side==='w'?num+'. ':!seq.length?num+'… ':'')+move.san);}catch{break;}
 }
 displayed[idx]={fmt,seq};$('lines').replaceChildren();
 Object.keys(displayed).sort((a,b)=>a-b).forEach(k=>{const p=document.createElement('div');p.className='pv';const b=document.createElement('b');b.textContent=displayed[k].fmt;const s=document.createElement('span');s.textContent=displayed[k].seq.join(' ');p.append(b,s);$('lines').append(p);});
 if(idx===1){$('score').textContent=fmt;$('fill').style.width=(isMate?(value>0?98:2):50+47*Math.tanh(value/380))+'%';$('depth').textContent='Глубина '+depth[1];const n=line.match(/\bnps (\d+)/);if(n)$('speed').textContent=Number(n[1]).toLocaleString('ru-RU')+' узлов/с';}
}
function enginePosition(ply=cursor){
 return 'position '+(start===START?'startpos':'fen '+start)+(ply?' moves '+moves.slice(0,ply).join(' '):'');
}
function analyze(type){
 if(busy||result())return;
 const fen=fens[cursor],side=game.turn();busy=type;retryKind=null;notice='';resetAnalysis();render();
 runner.run({kind:kind(),hash:cfg.hash,threads:cfg.threads,pv:type==='analysis'?cfg.variations:1,ms:type==='move'?activePace().moveMs:activePace().analysisMs,position:enginePosition(),
 progress:(d,t)=>{const msg='Подготовка '+kindLabel()+' · '+Math.floor(100*d/t)+'%';$('message').textContent=msg;$('engineState').textContent=prettySize(d)+' / '+prettySize(t);},
 status:s=>{$('engineState').textContent=s;$('message').textContent=s;},
 info:s=>showPV(s,side),
 fail:msg=>{busy=null;retryKind=type;notice='Расчёт остановлен. '+msg+' Позиция сохранена.';$('engineState').textContent=msg;render();},
 done:uci=>{busy=null;if(fens[cursor]!==fen)return;
  const m=game.moves({verbose:true}).find(m=>m.lan===uci);
  if(!m){retryKind=type;notice='Движок не вернул допустимый ход.';render();return;}
  if(type==='move'){game.move(m.lan);const reason=claimReason(game,true);game.undo();if(reason){conclusion='Ничья · '+reason+' (заявлен '+m.san+')';save();render();}else finishMove(m.lan);}
  else{if(type==='hint'){hintSquares=[m.from,m.to];notice='Подсказка: '+m.san+' ('+m.from+'–'+m.to+').';}render();}
 }});
}
function scheduleMove(){queueMicrotask(()=>{
 if(!fullDead||document.hidden||$('dialog').open||busy||retryKind||cfg.mode==='study'||cursor!==moves.length||result())return;
 if(game.turn()===cfg.human)return;
 const draw=claimReason();if(draw){conclusion='Ничья · '+draw;render();save();return;}analyze('move');
});}
function navigate(n){invalidate();cursor=Math.max(0,Math.min(moves.length,n));game=new Chess(fens[cursor]);save();render();scheduleMove();}
function closeDlg(){if($('dialog').open)$('dialog').close();}
function openDlg(title,html){$('dlgTitle').textContent=title;$('dlg').onclick=null;$('dlg').innerHTML=html;if(!$('dialog').open)$('dialog').showModal();}
function field(id,label,options,selected){return '<label class="field">'+label+'<select id="'+id+'">'+options.map(([v,t])=>'<option value="'+v+'" '+(String(v)===String(selected)?'selected':'')+'>'+t+'</option>').join('')+'</select></label>';}
function newGame(mode=cfg.mode){
 let preset=cfg.preset;
 openDlg('Новая партия',field('mode','Режим',[['training','Тренировка с разбором ходов'],['play','Против движка'],['study','Разбор за обе стороны']],mode)+field('side','Ваш цвет',[['w','Белые'],['b','Чёрные'],['random','Случайный']],cfg.human)+paceSlider('new-pace',preset)+'<p class="help">Текущую партию можно сохранить в разделе «Позиция и PGN».</p><button class="primary wide" id="begin">Начать партию</button>');
 connectPaceSlider('new-pace',index=>{preset=index;});
 $('begin').onclick=()=>{const s=$('side').value;invalidate();cfg.mode=$('mode').value;cfg.human=s==='random'?(Math.random()<.5?'w':'b'):s;start=START;moves=[];cursor=0;flipped=cfg.human==='b';conclusion='';cfg.preset=preset;lessons=[];reindex();save();closeDlg();mountPace();render();scheduleMove();};
}
function settings(){
 const maxThreads=sharedThreads?Math.min(8,navigator.hardwareConcurrency||2):1;
 openDlg('Настройки',field('net','Нейросеть',[['full','Full · полная сеть'],['lite','Lite · быстрый запуск']],cfg.net)+field('hash','Память для хеш-таблицы',[16,32,64,128,256].map(n=>[n,n+' МБ']),cfg.hash)+field('threads','Потоки Full',Array.from({length:maxThreads},(_,i)=>[i+1,String(i+1)]),Math.min(maxThreads,cfg.threads))+(!sharedThreads?'<p class="help">Сейчас доступен один поток. Несколько потоков требуют изолированной вкладки.</p>':'')+field('vars','Варианты в разборе',[1,2,3,4,5].map(n=>[n,String(n)]),cfg.variations)+'<button class="primary wide" id="apply">Применить</button><hr><p class="help">'+(offlineFile?'Обе сети включены в этот файл.':'Откройте игру с экрана «Домой». Выбранная сеть сохранится автоматически, пока есть интернет.')+'</p>'+(!offlineFile?'<button class="soft wide" id="offline">Сохранить для офлайна</button><p id="offstate" class="help" role="status"></p>':''));
 const applyConfig=()=>{invalidate();cfg.net=$('net').value;cfg.hash=+$('hash').value;cfg.threads=+$('threads').value;cfg.variations=+$('vars').value;save();render();scheduleMove();};
 $('apply').onclick=()=>{applyConfig();closeDlg();prepareStandalone();};
 if($('offline')){$('offline').onclick=()=>prepareOffline($('net').value==='lite'?'lite':sharedThreads&&+$('threads').value>1?'multi':'full');}
}
function dataTools(){
 openDlg('Позиция и PGN','<label class="field">Позиция FEN<textarea id="fen" spellcheck="false"></textarea></label><div class="actions"><button id="import" class="soft">Открыть для разбора</button></div><p class="help">Открытие FEN начнёт новую партию с заданной позиции.</p><button id="pgn" class="primary wide">Сохранить партию PGN</button><p id="io" class="help"></p>');$('fen').value=game.fen();
 $('import').onclick=()=>{try{const b=new Chess($('fen').value.trim());const enemy=b.turn()==='w'?'b':'w';const enemyKing=b.findPiece({color:enemy,type:'k'})[0];if(enemyKing&&b.isAttacked(enemyKing,b.turn()))throw Error();invalidate();cfg.mode='study';lessons=[];start=b.fen();moves=[];cursor=0;conclusion='';reindex();save();closeDlg();mountPace();render();}catch{$('io').textContent='Некорректная позиция FEN.';}};
 $('pgn').onclick=()=>{const b=new Chess(start);for(const m of moves)b.move(m);const saved=cursor;cursor=moves.length;const old=game;game=b;const out=result();const score=b.isCheckmate()?(b.turn()==='w'?'0-1':'1-0'):out?'1/2-1/2':'*';cursor=saved;game=old;
 b.setHeader('Event','Vesper Gambit');b.setHeader('White',cfg.mode==='study'?'White':cfg.human==='w'?'Player':'Stockfish 19');b.setHeader('Black',cfg.mode==='study'?'Black':cfg.human==='b'?'Player':'Stockfish 19');b.setHeader('Result',score);
 const url=URL.createObjectURL(new Blob([b.pgn()],{type:'application/x-chess-pgn'}));const a=document.createElement('a');a.href=url;a.download='vesper-gambit.pgn';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);};
}
const standaloneApp=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function showOfflineStatus(message){
 for(const element of [$('offlineStatus'),$('offstate')]){
  if(element){element.hidden=false;element.textContent=message;}
 }
}
function prepareOffline(k){
 if(offlinePreparation){
  if(offlinePreparation.kind!==k)offlinePreparation.promise.then(()=>prepareOffline(k));
  return;
 }
 const button=$('offline');
 if(button)button.disabled=true;
 const promise=(async()=>{
  const download=new AbortController();
  try{
   if(!('serviceWorker' in navigator)||!window.caches)throw Error('Откройте игру в Safari.');
   const existing=await navigator.serviceWorker.getRegistration();
   const reg=existing?.active?existing:await navigator.serviceWorker.register('./sw.js');
   let timeout;
   try{
    await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{
     timeout=setTimeout(()=>reject(Error('Проверьте соединение и повторите.')),30000);
    })]);
   }finally{clearTimeout(timeout);}
   if(!reg.active)throw Error('Автономная оболочка недоступна.');
   const spec=ENGINES[k],cache=await caches.open(assetCache);
   if(!(await Promise.all(spec.parts.map(p=>cache.match('./engine/'+p.id+'.bin')))).every(Boolean)){
    showOfflineStatus('Сохранение для офлайна · '+prettySize(spec.size));
    const countBytes=engineDownloadProgress(spec.size,(done,total)=>{
     showOfflineStatus('Сохранение для офлайна · '+prettySize(done)+' / '+prettySize(total));
    });
    await loadEngineParts(spec.parts,part=>readPart(part,cache,download.signal,countBytes(part)));
    for(const part of spec.parts){
     if(!await cache.match('./engine/'+part.id+'.bin'))throw Error('Недостаточно свободного места.');
    }
   }
   await navigator.storage?.persist?.().catch(()=>false);
   showOfflineStatus('Готово к офлайн-игре · '+(k==='lite'?'Lite':'Full'));
  }catch(error){showOfflineStatus('Автономная копия не завершена. '+error.message);}
  finally{download.abort();offlinePreparation=null;if(button)button.disabled=false;}
 })();
 offlinePreparation={kind:k,promise};
}
function prepareStandalone(){
 if(!offlineFile&&standaloneApp)prepareOffline(kind());
}
$('board').onclick=e=>{const b=e.target.closest('[data-sq]');if(b)squareClick(b.dataset.sq);};
setupBoardPreview();
$('new').onclick=()=>newGame();$('training-start').onclick=()=>newGame('training');$('settings').onclick=settings;$('data').onclick=dataTools;$('close').onclick=closeDlg;
$('flip').onclick=()=>{flipped=!flipped;save();render();};
$('undo').onclick=()=>{invalidate();if(conclusion){conclusion='';}else{let n=cursor<moves.length?cursor:Math.max(0,moves.length-1);if(cfg.mode!=='study'&&n>0&&fens[n].split(' ')[1]!==cfg.human)n--;moves=moves.slice(0,n);cursor=n;}lessons=lessons.slice(0,moves.length);reindex();save();render();scheduleMove();};
$('history').onclick=e=>{const b=e.target.closest('[data-ply]');if(b)navigate(+b.dataset.ply);};$('first').onclick=()=>navigate(0);$('prev').onclick=()=>navigate(cursor-1);$('next').onclick=()=>navigate(cursor+1);$('last').onclick=()=>navigate(moves.length);
$('hint').onclick=()=>onTrainingTurn()?revealLessonHint():analyze('hint');$('analyze').onclick=()=>{if(busy){invalidate();render();}else analyze('analysis');};
$('position-coach').onclick=()=>openPositionCoach();
$('retry').onclick=()=>{const type=retryKind;retryKind=null;if(type==='lesson')lessonRetry?.();else if(type==='move')scheduleMove();else analyze(type||'move');};
$('claim').onclick=()=>{const now=claimReason();if(now){invalidate();conclusion='Ничья · '+now;save();}else{claimIntent=!claimIntent;notice=claimIntent?'Укажите ход, которым заявляете ничью. Повторное нажатие отменит заявление.':'';}render();};
$('about').onclick=()=>openDlg('Vesper Gambit','<p>Локальная шахматная студия на Stockfish 19 с нейросетью NNUE. Тренер объясняет варианты по-русски, проверяет предложенные ходы и сохраняет ошибки для повторения в этом браузере. Продолжительность глубокого расчёта выбираешь ты.</p><p class="help">Движок Stockfish и порт Stockfish.js распространяются по GPLv3. Правила ходов — chess.js (BSD-2-Clause), проверка мёртвых позиций — CHA-Solver (MIT). Фигуры — Colin M. L. Burnett, GPL.</p><p class="help">Встроены распознавание доказанных мёртвых позиций и правила заявляемых и автоматических ничьих. Редкие недоказанные мёртвые позиции могут остаться в игре.</p><p><a href="https://github.com/nmrugg/stockfish.js/tree/v19.0.1" target="_blank" rel="noopener">Исходники Stockfish.js 19.0.1</a></p><p><a href="./Vesper-source.zip" download>Исходный код и лицензии приложения</a></p>');
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(busy==='coach')activeCoach?.pause();else if(busy){invalidate();render();}else runner.cancel();save();}else scheduleMove();});
if(!offlineFile&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
restore();reindex();mountPace();render();prepareStandalone();
$('dialog').addEventListener('close',()=>{closePositionCoach();scheduleMove();});
try{const bytes=decode64(document.getElementById('deadwasm').textContent);fullDead=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;render();scheduleMove();}catch(e){notice='Модуль проверки позиции не запустился. Откройте приложение в современном Safari.';render();}

function setupBoardPreview(){
 const button=$('board-preview');
 if(!HTMLCanvasElement.prototype.captureStream||typeof MediaRecorder==='undefined')return;
 const mimeType=['video/mp4','video/webm'].find(type=>MediaRecorder.isTypeSupported(type));
 if(!mimeType)return;
 const mode='picture-in-picture';
 const dialog=$('dialog');
 let generation=0,videoUrl;
 dialog.addEventListener('close',()=>{
  generation++;
  if(videoUrl){URL.revokeObjectURL(videoUrl);videoUrl=null;}
 });
 button.hidden=false;
 button.onclick=async()=>{
  const request=++generation;
  openDlg('Плавающий просмотр',
   '<video id="preview-video" aria-label="Видео текущей позиции" playsinline muted loop controls hidden style="width:100%;aspect-ratio:1;background:#331c2a;border-radius:9px"></video>'+
   '<p class="help" id="preview-status" role="status">Готовлю снимок позиции…</p>'+
   '<button class="primary wide" id="preview-float" hidden>Открыть поверх других приложений</button>');
  const video=$('preview-video'),status=$('preview-status'),float=$('preview-float');
  try{
   const image=new Image();
   image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(boardPreviewSvg());
   await image.decode();
   if(request!==generation)return;
   const clip=await recordBoardPreview(image,mimeType);
   if(request!==generation)return;
   videoUrl=URL.createObjectURL(clip);
   video.addEventListener('error',()=>{status.textContent='Браузер не смог воспроизвести снимок.';});
   video.addEventListener('loadeddata',()=>{
    video.hidden=false;
    const supported=typeof video.webkitSupportsPresentationMode==='function'
     ?video.webkitSupportsPresentationMode(mode)
     :document.pictureInPictureEnabled&&typeof video.requestPictureInPicture==='function';
    float.hidden=!supported;
    status.textContent=supported
     ?'В окне будет снимок этой позиции. Для нового снимка откройте просмотр снова.'
     :'Если вы открыли игру с иконки, попробуйте открыть её в Safari.';
   },{once:true});
   video.src=videoUrl;
   float.onclick=()=>{
    video.play().catch(()=>{});
    try{
     if(typeof video.webkitSetPresentationMode==='function'){
      video.webkitSetPresentationMode(mode);
     }else{
      video.requestPictureInPicture().catch(()=>{status.textContent='Запустите видео и нажмите кнопку снова.';});
     }
    }catch{status.textContent='Запустите видео и нажмите кнопку снова.';}
   };
  }catch{
   if(request===generation)status.textContent='Не удалось подготовить видео позиции в этом браузере.';
  }
 };
}

function boardPreviewSvg(){
 const cells=Array.from($('board').children,(cell,index)=>{
  const x=index%8,y=Math.floor(index/8);
  const fill=getComputedStyle(cell).backgroundColor;
  const id=cell.querySelector('svg.piece use')?.getAttribute('href')?.slice(1);
  const figure=id?document.getElementById(id)?.cloneNode(true):null;
  figure?.removeAttribute('id');
  const square=cell.dataset.sq;
  return '<g transform="translate('+x*60+' '+y*60+')">'+
   '<rect width="60" height="60" fill="'+fill+'"/>'+
   (cell.classList.contains('past')?'<rect width="60" height="60" fill="#e9c850" opacity=".47"/>':'')+
   (figure?'<g transform="translate(4 4) scale(1.15)">'+figure.outerHTML+'</g>':'')+
   '<g fill="#331c2a" font-family="sans-serif" font-size="11" font-weight="bold">'+
   (x===0?'<text x="3" y="12">'+square[1]+'</text>':'')+
   (y===7?'<text x="50" y="57">'+square[0]+'</text>':'')+'</g></g>';
 });
 return '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 480 480">'+cells.join('')+'</svg>';
}

function recordBoardPreview(image,mimeType){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=480;
 const context=canvas.getContext('2d');
 if(!context)throw Error('Canvas unavailable');
 const draw=()=>context.drawImage(image,0,0,480,480);
 draw();
 const stream=canvas.captureStream(15);
 return new Promise((resolve,reject)=>{
  let paintTimer,stopTimer,deadline;
  const cleanup=()=>{
   clearInterval(paintTimer);clearTimeout(stopTimer);clearTimeout(deadline);
   for(const track of stream.getTracks())track.stop();
  };
  try{
   const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:400000});
   const chunks=[];
   recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
   recorder.onerror=event=>{cleanup();reject(event.error);};
   recorder.onstop=()=>{
    cleanup();
    if(chunks.length)resolve(new Blob(chunks,{type:recorder.mimeType||mimeType}));
    else reject(Error('Empty video'));
   };
   recorder.start();
   paintTimer=setInterval(draw,65);
   stopTimer=setTimeout(()=>{if(recorder.state!=='inactive')recorder.stop();},1050);
   deadline=setTimeout(()=>{cleanup();reject(Error('Video encoding timed out'));},6000);
  }catch(error){cleanup();reject(error);}
 });
}

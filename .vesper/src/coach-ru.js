// The coaching agent describes verified analysis and selects the relevant lesson.
const lessonGrades={
 best:'Лучший ход',good:'Хороший ход',inaccuracy:'Неточность',mistake:'Ошибка',blunder:'Грубая ошибка'
};
const majorError=grade=>grade==='mistake'||grade==='blunder';
const coachPiece={p:'пешку',n:'коня',b:'слона',r:'ладью',q:'ферзя',k:'короля'};

function lessonValue(line){
 if(line.kind==='mate')return line.score>0?'мат сопернику в '+line.score:'мат в пользу соперника в '+Math.abs(line.score);
 return (line.score>0?'+':'')+(line.score/100).toFixed(2).replace('.',',');
}

function coachStep(step){
 const {move,check,mate,capturedSquare,castles,center,targets,development}=step;
 if(mate)return move.san+' ставит мат.';
 const details=[];
 if(move.captured)details.push('берёт '+coachPiece[move.captured]+' на '+capturedSquare);
 if(move.promotion)details.push('превращает пешку в '+coachPiece[move.promotion]);
 if(check)details.push('даёт шах');
 if(castles)details.push('уводит короля с вертикали e и подключает ладью');
 if(targets.length)details.push('нападает на '+targets.map(p=>coachPiece[p.type]+' на '+p.square).join(' и '));
 if(center.length)details.push('берёт под контроль '+center.join(', '));
 if(development)details.push('выводит '+coachPiece[move.piece]+' с задней линии');
 return details.length?move.san+' '+details.join(', ')+'.':
  move.san+' переводит фигуру '+move.from+' → '+move.to+'.';
}

function lessonPattern(facts,blind=false){
 const [first,reply,follow]=facts.steps;
 if(!first)return {topic:'Расчёт',idea:'Выбери ход и проверь сильнейший ответ соперника.'};
 if(blind){
  if(first.mate)return {topic:'Мат',idea:'Есть мат в один. Проверь шахи и поля отхода короля.'};
  if(first.check)return {topic:'Шах',idea:'Начни с форсирующих шахов. На каждый найди лучший ответ соперника.'};
  if(first.move.captured)return {topic:'Взятие',idea:'Сравни взятия. Для каждого досчитай ответ соперника и следующий ход.'};
  if(first.castles)return {topic:'Безопасность короля',idea:'Проверь, как одним ходом обезопасить короля и подключить ладью.'};
  if(first.targets.length)return {topic:'Угроза',idea:'Найди ход, который создаёт угрозу более ценной фигуре.'};
  if(first.center.length)return {topic:'Контроль центра',idea:'Сравни, какой ход даёт больше контроля над центральными полями.'};
  return {topic:'План в позиции',idea:'Выбери два кандидата и для каждого найди самый неприятный ответ соперника.'};
 }
 if(first.mate)return {topic:'Мат',idea:coachStep(first)+' У короля нет легального выхода из-под шаха.'};
 if(reply?.mate)return {topic:'Угроза мата',idea:coachStep(reply)+' Перед своим ходом проверь все шахи соперника.'};
 if(first.move.isCapture()&&reply?.move.isCapture()&&first.move.to===reply.move.to){
  const exchanges=facts.steps.slice(0,4).filter((step,index)=>{
   return facts.steps.slice(0,index+1).every(s=>s.move.isCapture()&&s.move.to===first.move.to);
  });
  const gain=exchanges.reduce((sum,s,index)=>sum+(index%2?-1:1)*lessonPieceValue[s.move.captured],0);
  const balance=gain===0?'Приблизительный баланс взятых фигур равен.':
   'По примерной стоимости фигур этот отрезок даёт '+(gain>0?'+':'')+gain+' со стороны первого хода.';
  return {topic:'Размен',idea:'На '+first.move.to+' идут '+exchanges.map(s=>s.move.san).join(' → ')+'. '+balance};
 }
 if(reply?.move.captured&&reply.capturedSquare===first.move.to&&
    (!follow?.move.captured||follow.capturedSquare!==reply.move.to)&&
    lessonPieceValue[reply.move.captured]>(lessonPieceValue[first.move.captured]||0)){
  return {topic:'Фигура под ударом',idea:coachStep(reply)+' В показанной линии немедленного ответного взятия на '+reply.move.to+' нет.'};
 }
 const topic=first.move.promotion?'Превращение':first.castles?'Безопасность короля':
  first.check?'Шах':first.move.captured?'Взятие':first.targets.length?'Угроза':
  first.center.length?'Контроль центра':first.development?'Развитие':'План в позиции';
 return {topic,idea:coachStep(first)+(reply?' В расчёте соперник отвечает '+reply.move.san+
  (follow?', затем следует '+follow.move.san:'')+'.':'')};
}

function lessonReply(facts){
 const reply=facts.steps[1];
 return reply?'Ответ в расчёте. '+coachStep(reply):
  facts.steps[0]?.mate?'Первый ход завершает партию матом.':'В показанной линии следующий ход отсутствует.';
}

function coachComparison(best,played){
 const first=best.moves[0], candidate=played.moves[0];
 if(!first||!candidate)return 'Stockfish ещё собирает продолжения.';
 const why=lessonPattern(best).idea;
 if(first.lan===candidate.lan)return 'Ход '+first.san+' стоит первым в этом расчёте. '+why;
 const firstValue=lessonValue(best.line), otherValue=lessonValue(played.line);
 const depth=best.line.depth===played.line.depth?'':' Варианты рассчитаны на глубинах '+best.line.depth+' и '+played.line.depth+'.';
 const result='Оценка со стороны хода. '+first.san+' — '+firstValue+', '+candidate.san+' — '+otherValue+'.'+depth;
 return result+' '+why+' После '+candidate.san+' проверь ответ соперника. '+(played.steps[1]?coachStep(played.steps[1]):lessonReply(played));
}

function coachQuestion(facts,input){
 if(/угроз|соперник|ответ|опасн|защит|наказ|тактик/i.test(input)){
  return lessonReply(facts)+(facts.steps[2]?' Твой следующий ход в линии. '+coachStep(facts.steps[2]):'');
 }
 if(/план|иде[яюи]|как играть|зачем|почему|объясни|смысл|позици/i.test(input))return lessonPattern(facts).idea;
 if(/оцен|глубин|счёт|балл|шанс/i.test(input)){
  const {line}=facts;
  const wdl=line.wdl?' Модель Stockfish, победа / ничья / поражение — '+line.wdl.map(n=>(n/10).toLocaleString('ru-RU')+'%').join(' / ')+'.':'';
  return 'Оценка со стороны хода — '+lessonValue(line)+'. Глубина '+line.depth+'.'+wdl;
 }
 return null;
}

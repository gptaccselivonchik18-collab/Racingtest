function coachNotation(text){
 return text.match(/(?<![\p{L}\p{N}])(?:[a-h][1-8][–—−→ -]?[a-h][1-8][qrbn]?|(?:Кр|[KQRBNКСЛФ])?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBNФЛСК])?|[0OО][-–][0OО](?:[-–][0OО])?)[+#]?(?![\p{L}\p{N}])/giu)||[];
}

function coachIntent(text,puzzle,previousChess){
 if(/(?:верни|назад|вернёмся|вернемся|хватит).{0,30}(?:парт|доск|задач)|(?:моя|исходная|текущая) позиция/i.test(text))return 'board';
 if(/(?:(?:давай|хочу|можно|дай|подбери|покажи|пореша|потренир).{0,42}(?:задач|по моим ошибк)|(?:следующ|ещё|еще|нов).{0,14}задач|решать задач|задач[аиу]?\s*(?:пожалуйста)?[?.!]*$)/i.test(text)||
  (puzzle&&/^(?:давай )?(?:ещ[её]|следующ\p{L}*|сложнее|полегче|попроще|другую)[.!? ]*$/iu.test(text)))return 'puzzle';
 if(puzzle&&/покажи (?:решение|ответ)|сдаюсь|как решается/i.test(text))return 'solution';
 if(puzzle&&/подска|нам[её]к|маленькую помощь|не вижу/i.test(text))return 'hint';
 if(coachNotation(text).length||
  /шахмат|сильн.{0,6} ход|пешк|конём|конем|ладь|корол|слон|ферз|(?:^|\s)(?:шах|мат)(?=[?!. ,]|$)|дебют|эндшпил|миттельшпил|позици|соперник|какой.{0,15}ход|что делать в таком случае|что.{0,8}(?:тут|здесь).{0,15}(?:делать|видишь|сыграть)|как.{0,20}(?:тут|здесь|ты).{0,15}(?:лучш|сыгра)|разбери|оценк/i.test(text)||
  (previousChess&&/^(?:а )?(?:почему|и что|что дальше|а дальше|в чём идея|в чем идея|поясни|поподробнее)[?.! ]*$/i.test(text)))return 'chess';
 return 'talk';
}

function coachChessEvidence(fen,best,played){
 const bestFacts=lessonFacts(fen,best);
 const playedFacts=played?lessonFacts(fen,played):null;
 const encode=(label,facts)=>label+' '+facts.moves.slice(0,6).map(move=>move.san).join(' → ')+'. '+
  'Оценка для стороны хода '+lessonValue(facts.line)+', глубина '+facts.line.depth+'. '+
  facts.steps.slice(0,4).map(coachStep).join(' ');
 const context=encode('Первый вариант Stockfish.',bestFacts)+
  (playedFacts&&played.pv[0]!==best.pv[0]?'\n'+encode('Проверенный ход пользователя.',playedFacts):'');
 return {bestFacts,playedFacts,context};
}

function coachCheckProse(text,context){
 if(!text||text.length>1650||!/[а-яё]{3}/i.test(text)||/<\/?think>|\[\[|\]\]/i.test(text))return '';
 const turnLetters={Кр:'K',К:'N',С:'B',Л:'R',Ф:'Q'};
 const normalize=value=>value.trim().replace(/^(Кр|[КСЛФ])(?=[a-h])/u,letter=>turnLetters[letter])
  .replace(/[–—−→\s-]/g,'').replace(/[0OoОо]/g,'O').replace(/[+#]$/,'').toLowerCase();
 const allowed=new Set(coachNotation(context).flatMap(move=>{
  const value=normalize(move);
  return [value,...(value.match(/[a-h][1-8]/g)||[])];
 }));
 const scores=context.match(/[+−-]?\d+[,.]\d+/g)||[];
 if(coachNotation(text).some(move=>!allowed.has(normalize(move)))||
  (text.match(/[+−-]?\d+[,.]\d+/g)||[]).some(score=>!scores.some(value=>value.replace(',','.')===score.replace(',','.'))))return '';
 return text;
}

function coachBoardMessage(evidence,input){
 const {bestFacts,playedFacts}=evidence;
 const first=bestFacts.moves[0], start=bestFacts.steps[0];
 const pattern=lessonPattern(bestFacts);
 if(playedFacts){
  if(playedFacts.moves[0]?.lan===first?.lan)
   return 'Я и сам поставил бы '+first.san+' первым. '+coachWhy(start,pattern)+' Попробуй заранее назвать мой лучший ответ за другую сторону.';
  const tried=playedFacts.steps[0],reply=playedFacts.steps[1];
  if(reply?.mate)return 'Вот где проблема с '+tried.move.san+': '+coachStep(reply)+' Перед тем как двигать фигуру, задай себе один вопрос: какие шахи я только что разрешил? Я бы рассмотрел '+first.san+'. '+coachWhy(start,pattern);
  const grade=lessonGrade(bestFacts.line,playedFacts.line);
  const judgment=grade==='good'?'Разница по расчёту небольшая. Здесь есть смысл понять обе идеи.':
   'Я предпочитаю '+first.san+'. Сравни, что получает соперник после твоего варианта.';
  return judgment+' '+coachWhy(start,pattern)+' После '+tried.move.san+' '+(reply?coachStep(reply):'вариант здесь заканчивается.')+
   (tried.move.piece==='p'&&/[ah]/.test(tried.move.from[0])&&!tried.center.length&&reply?.center.length?
    ' Пока крайняя пешка делает ход, соперник успевает побороться за центр.':'');
 }
 if(/оценк|глубин|счёт|балл/i.test(input))
  return (coachQuestion(bestFacts,'оценка')||'')+' Эта оценка относится к текущему расчёту. На доске посмотри, за счёт какого хода сторона получает преимущество.';
 if(/ответит|соперник|ответный|угроз/i.test(input)&&bestFacts.steps[1])
  return 'Я начал бы с '+first.san+'. '+coachStep(bestFacts.steps[1])+
   (bestFacts.steps[2]?' После этого '+coachStep(bestFacts.steps[2]):'');
 return 'Я бы всерьёз рассмотрел '+first.san+'. '+coachWhy(start,pattern)+
  (bestFacts.steps[2]?' Дальше важен '+bestFacts.steps[2].move.san+'. '+coachStep(bestFacts.steps[2]):'');
}

function coachWhy(step,pattern){
 if(step.mate)return coachStep(step)+' Королю больше некуда уйти, а шах нельзя закрыть или снять взятием.';
 if(step.check&&step.targets.length)return coachStep(step)+' Ты выигрываешь темп: соперник обязан снять шах, прежде чем сможет заняться угрозой.';
 if(step.castles)return 'Одним ходом ты уводишь короля с вертикали e и даёшь ладье работу. Это важно, когда центр может открыться.';
 if(step.center.length&&!step.move.captured)return coachStep(step)+' Эти поля дают фигурам опорные точки, а сопернику приходится с ними считаться.';
 return pattern.idea;
}

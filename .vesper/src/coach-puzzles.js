// Training positions composed for this coach. The engine grades every attempt.
const coachPuzzles=[
 {id:'rook-back-rank',theme:'мат',level:1,fen:'6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
  prompt:'Ты за белых. Чёрный король спрятался за своими пешками. Найдёшь мат в один?',
  hint:'Посмотри, может ли король уйти с последней горизонтали.'},
 {id:'queen-and-king',theme:'мат',level:1,fen:'7k/8/5KQ1/8/8/8/8/8 w - - 0 1',
  prompt:'Белые ходят. Здесь ферзь и король могут закончить партию одним ходом. Как?',
  hint:'Ферзю нужна клетка, на которой его защищает собственный король.'},
 {id:'black-corner',theme:'мат',level:1,fen:'8/8/8/8/8/5kq1/8/7K b - - 0 1',
  prompt:'Теперь ты за чёрных. Сначала посчитай, какие клетки остались белому королю. Затем поставь мат в один.',
  hint:'Тебе нужен шах, при котором ферзь одновременно закрывает оба пути отхода.'},
 {id:'knight-double',theme:'вилка',level:2,fen:'5k1q/8/8/4N3/8/8/P4PPP/3R2K1 w - - 0 1',
  prompt:'Ты за белых. Ферзь сильнее коня, если смотреть на стоимость. А если посмотреть на поля? Найди ход, который меняет расклад.',
  hint:'У коня есть ход с шахом. Проверь, на что ещё он будет нападать с этой клетки.'},
 {id:'rook-discovery',theme:'вскрытый шах',level:2,fen:'4k3/3q4/8/8/4B3/8/5PPP/4R1K1 w - - 0 1',
  prompt:'Белые ходят. Слон стоит перед ладьёй на одной вертикали с чёрным королём. Можно ли использовать это с темпом?',
  hint:'Убери слона с вертикали так, чтобы у него появилась работа, пока ладья даёт шах.'},
 {id:'promotion-race',theme:'эндшпиль',level:2,fen:'8/2P5/8/8/8/7k/7p/K7 w - - 0 1',
  prompt:'Белые ходят. Обе пешки почти дошли до конца. Проверь, можно ли превратить свою с темпом или подготовить защиту.',
  hint:'Посмотри, какие линии открываются у новой фигуры и что будет после превращения чёрной пешки.'},
 {id:'two-step-mate',theme:'мат',level:3,fen:'7k/8/4K3/8/8/1Q6/8/8 w - - 0 1',
  prompt:'Ход белых. Мата в один здесь нет. Как вынудить короля пойти туда, где следующим ходом уже будет мат?',
  hint:'Проверь тихие ходы королём. После своего хода перечисли все ответы чёрных.'},
 {id:'opposition',theme:'эндшпиль',level:3,fen:'4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
  prompt:'Ход белых. Одинокая пешка может стать ферзём, но решает положение королей. Как продолжишь?',
  hint:'Сравни ход королём и ход пешкой. После каждого представь, куда чёрный король встанет перед пешкой.'}
];

const coachPuzzleKey='vesper-coach-puzzles-1';
function coachPuzzleProgress(){
 try{return JSON.parse(localStorage.getItem(coachPuzzleKey)||'{}')||{};}
 catch{return {};}
}
function coachSavePuzzle(id){
 const records=coachPuzzleProgress();
 records[id]=(Number(records[id])||0)+1;
 try{localStorage.setItem(coachPuzzleKey,JSON.stringify(records));}catch{}
}
function coachPickPuzzle(input,current){
 if(/(?:по|мои|из).*ошибк|разбор.*ошибк/i.test(input)){
  const record=coachArchive().find(entry=>!entry.solved&&entry.item.fen!==current?.fen)||
   coachArchive().find(entry=>entry.item.fen!==current?.fen);
  if(record)return {id:record.key,fen:record.item.fen,theme:'из твоей партии',level:2,review:record.item,
   prompt:'Эта позиция из твоей партии. Какой ход ты выберешь теперь? Сначала найди самый неприятный ответ соперника.',
   hint:'Когда найдёшь ход, попробуй за соперника ответить самым неприятным шахом или взятием.'};
 }
 const level=/сложн|трудн|сильн|продвинут/i.test(input)?Math.min(3,(current?.level||2)+1):
  /просто|лёгк|легк|полегче|попроще/i.test(input)?Math.max(1,(current?.level||2)-1):current?.level||null;
 const theme=/вилк/i.test(input)?'вилка':/вскрыт/i.test(input)?'вскрытый шах':
  /эндшпил|пешечн|превращ/i.test(input)?'эндшпиль':/мат/i.test(input)?'мат':null;
 const choices=coachPuzzles.filter(p=>p.id!==current?.id);
 const solved=coachPuzzleProgress();
 const score=p=>(theme&&p.theme!==theme?20:0)+(level?Math.abs(p.level-level)*4:0)+Math.min(3,Number(solved[p.id])||0);
 const prioritized=choices.sort((a,b)=>score(a)-score(b));
 return prioritized[0]||coachPuzzles[0];
}

function coachPuzzleCorrect(best,played){
 if(best.pv[0]===played.pv[0])return true;
 if(best.kind==='mate'&&best.score>0)return played.kind==='mate'&&played.score>0&&played.score<=best.score;
 return best.kind==='cp'&&played.kind==='cp'&&played.score>=best.score-28;
}

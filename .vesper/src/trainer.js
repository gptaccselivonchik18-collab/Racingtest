// The analysis agent turns UCI output into legal variations and board facts.
const lessonPieceValue={p:1,n:3,b:3,r:5,q:9,k:0};
const lessonCenter=['d4','e4','d5','e5'];

function lessonLine(text){
 const score=text.match(/\bscore (cp|mate) (-?\d+)\b/);
 const depth=text.match(/\bdepth (\d+)\b/);
 const pv=text.trim().match(/\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]? ?)+)$/);
 if(!score||!depth||!pv||/\b(?:lowerbound|upperbound)\b/.test(text))return null;
 const wdl=text.match(/\bwdl (\d+) (\d+) (\d+)\b/);
 return {kind:score[1],score:Number(score[2]),depth:Number(depth[1]),
  rank:Number(text.match(/\bmultipv (\d+)\b/)?.[1]||1),pv:pv[1].split(' '),
  ...(wdl?{wdl:wdl.slice(1).map(Number)}:{})};
}

function lessonGrade(best,played){
 if(best.pv[0]===played.pv[0])return 'best';
 if(played.kind==='mate'&&played.score<0&&(best.kind!=='mate'||best.score>0))return 'blunder';
 if(best.kind==='mate'&&best.score>0&&(played.kind!=='mate'||played.score<=0))return 'mistake';
 if(best.kind!=='cp'||played.kind!=='cp')return 'good';
 const loss=best.score-played.score;
 if(loss>=250||(best.score>=200&&played.score<=50&&loss>=180))return 'blunder';
 if(loss>=125)return 'mistake';
 return loss>=60?'inaccuracy':'good';
}

function lessonMoves(fen,pv){
 const board=new Chess(fen), moves=[];
 for(const uci of pv.slice(0,12)){
  try{moves.push(board.move(uci));}catch{break;}
 }
 return moves;
}

function lessonFacts(fen,line){
 const moves=lessonMoves(fen,line.pv);
 const steps=moves.map(move=>{
  const before=new Chess(move.before), after=new Chess(move.after);
  const enemy=after.turn();
  const center=lessonCenter.filter(square=>
   (move.to===square||after.attackers(square,move.color).includes(move.to))&&
   !before.attackers(square,move.color).includes(move.from));
  const targets=after.board().flat().filter(piece=>piece?.color===enemy&&piece.type!=='k'&&
   lessonPieceValue[piece.type]>lessonPieceValue[move.promotion||move.piece]&&
   after.attackers(piece.square,move.color).includes(move.to)&&
   !before.attackers(piece.square,move.color).includes(move.from)).map(({square,type})=>({square,type}));
  const capturedSquare=move.isEnPassant()?move.to[0]+move.from[1]:move.to;
  return {move,center,targets,check:after.isCheck(),mate:after.isCheckmate(),
   capturedSquare,castles:move.isKingsideCastle()||move.isQueensideCastle(),
   development:['n','b'].includes(move.piece)&&move.from[1]===(move.color==='w'?'1':'8')&&
    Number(move.before.split(' ')[5])<=18};
 });
 return {line,moves,steps};
}

function coachMove(board,input){
 const normalized=input.trim().replace(/^[\s"'«]+|[\s"'».?!»]+$/g,'')
  .replace(/^(Кр|[КСЛФ])(?=[a-h1-8x])/i,letter=>({кр:'K',к:'N',с:'B',л:'R',ф:'Q'}[letter.toLowerCase()]))
  .replace(/=([ФЛСК])/i,(_,letter)=>'='+({ф:'Q',л:'R',с:'B',к:'N'}[letter.toLowerCase()]))
  .replace(/[–—−→\s-]/g,'').replace(/[0OoОо]/g,'O').replace(/[+#]$/,'');
 if(!normalized)return null;
 return board.moves({verbose:true}).find(move=>move.lan===normalized.toLowerCase()||
  move.san.replace(/[+#]$/,'').replace(/-/g,'')===normalized)??null;
}

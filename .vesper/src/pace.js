const paceModes = [
    {name:'Instant', minutes:1, moveMs:350, analysisMs:850, lessonMs:1800},
    {name:'Medium', minutes:3, moveMs:1000, analysisMs:2400, lessonMs:3200},
    {name:'Hard', minutes:10, moveMs:2800, analysisMs:6500, lessonMs:5500}
];
const paceIndex = value => Number.isInteger(value) && paceModes[value] ? value : 1;
function paceSlider(id,index,legend='Темп партии'){
    const labels=paceModes.map((mode,i)=>'<button type="button" data-pace="'+i+'" aria-pressed="'+
        (i===index)+'"><strong>'+mode.name+'</strong><small>'+mode.minutes+' мин</small></button>').join('');
    return '<fieldset id="'+id+'" class="pace"><legend>'+legend+'</legend>'+
        '<div class="pace-options">'+labels+'</div>'+
        '<input type="range" min="0" max="2" value="'+index+
        '" aria-label="'+legend+'" aria-valuetext="'+paceModes[index].name+' '+paceModes[index].minutes+
        ' мин" style="--pace-fill:'+index*50+'%"></fieldset>';
}

function connectPaceSlider(id,onChange){
    const group=document.getElementById(id);
    const range=group.querySelector('input');
    const buttons=[...group.querySelectorAll('button')];
    function sync(index){
        range.value=index;
        range.style.setProperty('--pace-fill',index*50+'%');
        range.setAttribute('aria-valuetext',paceModes[index].name+' '+paceModes[index].minutes+' мин');
        buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
        onChange(index);
    }
    range.oninput=()=>sync(Number(range.value));
    buttons.forEach((button,i)=>{button.onclick=()=>sync(i);});
}

// OpenShelf interaction sound engine. No audio files or network requests.
const Sound=(()=>{
 let ctx,level=.36,enabled=true
 try{level=Number(localStorage.getItem('soundLevel')??.36);enabled=localStorage.getItem('soundEnabled')!=='0'}catch{}
 const notes={tap:[640,905],back:[580,420],save:[740,990,1245],download:[520,690,1040],error:[320,235]}
 function play(name='tap'){
  if(!enabled||!level)return
  try{
   if(!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)()
   if(ctx.state==='suspended')ctx.resume().catch(()=>{})
   const tone=notes[name]||notes.tap
   tone.forEach((hz,i)=>{
    const t=ctx.currentTime+i*(name==='tap'?.021:.048),o=ctx.createOscillator(),g=ctx.createGain()
    o.type='sine';o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(hz*.95,t+.065)
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.22*level,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+.094)
    o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+.10)
   })
  }catch{}
 }
 function store(){
  try{localStorage.setItem('soundLevel',String(level));localStorage.setItem('soundEnabled',enabled?'1':'0')}catch{}
  if(typeof window.soundChanged==='function')window.soundChanged({level,enabled})
 }
 function controls(){
 return '<section class="soundbox"><div><b>أصوات التفاعل</b><button id="soundOn" role="switch" aria-checked="'+enabled+'">'+(enabled?'مفعّلة':'مكتومة')+'</button></div><div><input aria-label="مستوى الصوت" id="volume" type="range" min="0" max="100" value="'+Math.round(level*100)+'"><output id="volumeText">'+Math.round(level*100)+'%</output><button id="testTone">تجربة</button></div></section>'
 }
 document.addEventListener('click',e=>{
  const el=e.target.closest('button,a,summary,select,[data-a],[data-action],.card')
  if(!el||el.disabled)return
  if(el.id==='soundOn'){
   enabled=!enabled;store();el.setAttribute('aria-checked',String(enabled));el.textContent=enabled?'مفعّلة':'مكتومة'
  }
  const a=el.dataset.a||el.dataset.action||el.id
  play(['quick','fav','review','save','testTone'].includes(a)?'save':['install','download','jobs','get'].includes(a)?'download':['back','cancel','close','dismiss','remove'].includes(a)?'back':'tap')
 },true)
 document.addEventListener('input',e=>{
  if(e.target.id==='volume'){level=Number(e.target.value)/100;document.querySelector('#volumeText').textContent=e.target.value+'%';store()}
 })
 document.addEventListener('change',e=>{if(e.target.id==='volume')play('save')})
 function restore(x){if(x&&Number.isFinite(x.level)){level=Math.min(1,Math.max(0,x.level));enabled=!!x.enabled}}
 return {controls,play,restore}
})()

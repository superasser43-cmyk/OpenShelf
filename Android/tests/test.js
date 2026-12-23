const vm=require('vm'),fs=require('fs'),assert=require('assert')
for(const path of ['../Ubuntu/','assets/']){
 const handlers={},els={},data={}
 let notes=0
 const param={setValueAtTime(){},exponentialRampToValueAtTime(){}}
 class AudioContext{
  currentTime=0
  createGain(){return {gain:param,connect(){}}}
  createOscillator(){return {frequency:param,connect(){},start(){notes++},stop(){}}}
 }
 const node=()=>({dataset:{},style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},hidden:false,value:'',textContent:'',innerHTML:'',querySelectorAll:()=>[],appendChild(){},insertAdjacentHTML(){},setAttribute(){},focus(){}})
 const document={querySelector:s=>els[s]??=node(),body:{classList:{toggle(){}}},addEventListener:(k,f)=>(handlers[k]??=[]).push(f)}
 const ctx=vm.createContext({window:{AudioContext,addEventListener(){}},document,URL,scrollTo(){},localStorage:{getItem:k=>data[k],setItem:(k,v)=>data[k]=v}})
 const run=s=>vm.runInContext(s,ctx)
 run(fs.readFileSync(path+'sound.js','utf8'))
 function click(id){handlers.click[0]({target:{closest:()=>({id,dataset:{},setAttribute(){},closest:()=>null})}})}
 click('tap');assert.equal(notes,2)
 click('soundOn');click('tap');assert.equal(notes,2)
 assert.equal(data.soundEnabled,'0')
 click('soundOn');click('testTone');assert.equal(notes,7)
 handlers.input[0]({target:{id:'volume',value:0}})
 click('tap');assert.equal(notes,7)
 if(path==='assets/'){
  run(fs.readFileSync(path+'icons.js','utf8'))
  run(fs.readFileSync(path+'store.js','utf8'))
  assert(els.main.innerHTML.includes('LocalSend'))
  assert(run("rank('app-arm64-v8a.apk','arm64-v8a')===3 && !rank('debug-arm64.apk','arm64-v8a') && !rank('foo-x86.apk','arm64-v8a')"))
  assert(run("!best([{name:'one-universal.apk'},{name:'two-universal.apk'}])"))
  assert(run("validFile('https://github.com/a/b/releases/download/v1/x.apk','a/b') && !validFile('https://example.org/a/b/releases/download/v1/x.apk','a/b')"))
  assert(run("formattedMd('> [!WARNING]\\n> careful','o/r','main').includes('mdAlert warning')"))
  assert(!run("formattedMd('<script>alert(1)</script> [x](javascript:alert(1))','o/r','main')").includes('<script>'))
  for(const p of ['library','wish','settings','jobs']){run("go('"+p+"')");assert(!els.main.innerHTML.includes('إعادة المحاولة'))}
  // Explore/search is local over the index: category, text and sort, and
  // non-Android items are excluded.  No Search API anywhere in the source.
  const idx={version:1,generated_at:'2026-12-21T00:00:00Z',categories:[],items:[
   {id:'a/ai',desc:'chat',stars:10,license:'MIT',topics:['artificial-intelligence'],categories:['privacy'],platforms:['android'],updated:'2026-12-01'},
   {id:'b/desk',desc:'chat',stars:99,license:'MIT',topics:[],categories:['privacy'],platforms:['ubuntu'],updated:'2026-12-02'}]}
  assert.equal(run("exploreSearch("+JSON.stringify(idx)+",'topic:privacy','stars').map(x=>x.id).join()"),'a/ai')
  assert.equal(run("exploreSearch("+JSON.stringify(idx)+",'chat','updated').length"),1)
  const src=fs.readFileSync('assets/store.js','utf8')
  assert(!src.includes('search/repositories'))
  assert(!/(?<![A-Za-z])(window\.)?(confirm|alert|prompt)\s*\(/.test(src))
  assert.equal(run("typeof askConfirm"),'function')
  assert(run("fileKind('x.dmg').badge.includes('مش لجهازك')"))
  assert(run("githubError({status:403,headers:{get:k=>k==='x-ratelimit-remaining'?'0':k==='x-ratelimit-reset'?'1797844232':null}}).includes('حد طلبات GitHub')"))
 }
 console.log(path,'OK')
}

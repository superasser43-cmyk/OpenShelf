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
 const document={querySelector:s=>els[s]??={},body:{classList:{toggle(){}}},addEventListener:(k,f)=>(handlers[k]??=[]).push(f)}
 const ctx=vm.createContext({window:{AudioContext,addEventListener(){}},document,URL,scrollTo(){},localStorage:{getItem:k=>data[k],setItem:(k,v)=>data[k]=v}})
 const run=s=>vm.runInContext(s,ctx)
 run(fs.readFileSync(path+'sound.js','utf8'))
 function click(id){handlers.click[0]({target:{closest:()=>({id,dataset:{},setAttribute(){}})}})}
 click('tap');assert.equal(notes,2)
 click('soundOn');click('tap');assert.equal(notes,2)
 assert.equal(data.soundEnabled,'0')
 click('soundOn');click('testTone');assert.equal(notes,7)
 handlers.input[0]({target:{id:'volume',value:0}})
 click('tap');assert.equal(notes,7)
 if(path==='assets/'){
  run(fs.readFileSync(path+'store.js','utf8'))
  assert(els.main.innerHTML.includes('LocalSend'))
  assert(run("rank('app-arm64-v8a.apk','arm64-v8a')===3 && !rank('debug-arm64.apk','arm64-v8a') && !rank('foo-x86.apk','arm64-v8a')"))
  assert(run("!best([{name:'one-universal.apk'},{name:'two-universal.apk'}])"))
  assert(run("validFile('https://github.com/a/b/releases/download/v1/x.apk','a/b') && !validFile('https://example.org/a/b/releases/download/v1/x.apk','a/b')"))
  for(const p of ['library','wish','settings','jobs']){run("go('"+p+"')");assert(!els.main.innerHTML.includes('إعادة المحاولة'))}
 }
 console.log(path,'OK')
}

const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert')
const elements={},events={}
function get(q){
 return elements[q]??={innerHTML:'',classList:{toggle(){},remove(){}},insertAdjacentHTML(pos,s){this.innerHTML+=s}}
}
const sample={id:'org/studio',desc:'<script>oops</script>',stars:44,topics:['linux'],categories:[],platforms:['ubuntu'],license:'MIT',updated:'2026-12-12'}
const state={jobs:{},prefs:{},host:{system:'Ubuntu',arch:'amd64'},library:{}}
const responses={state,info:sample,explore:{items:[sample],total:1,generated_at:'2026-12-21T00:00:00Z'},readme:'Hello',releases:['v3','v2','v1'].map((tag,i)=>({tag,beta:!i,date:'2026',files:[{name:'app-'+tag+'-amd64.deb',size:45,downloads:3,score:2},{name:'arm64.deb',size:33,downloads:1,score:0}]}))}
let request;const ops=[]
const ctx=vm.createContext({document:{querySelector:get,body:get('body'),addEventListener:(ev,fn)=>events[ev]=fn},window:{addEventListener(){}},location:{hash:'#session'},history:{replaceState(){}},sessionStorage:{},URL,scrollTo(){},setInterval(){},setTimeout(){},clearTimeout(){},confirm:()=>true,fetch:async(_,opts)=>{
 const d=JSON.parse(opts.body);ops.push(d.op)
 if(d.op==='job')request=d
 if(d.op==='save')state.prefs=d.prefs
 return {ok:true,json:async()=>responses[d.op]||{}}
}})
vm.runInContext(fs.readFileSync('extras.js','utf8'),ctx)
vm.runInContext(fs.readFileSync('ui.js','utf8'),ctx)
// Auto-approve the internal confirmation dialog in interaction tests.
vm.runInContext('window.askConfirm=askConfirm;askConfirm=async()=>true',ctx)
const click=(a,v='')=>events.click({target:{closest:()=>({dataset:{a,v}})}})
setImmediate(async()=>{
 assert(get('section').innerHTML.includes('GitHub'))
 assert.equal(get('header [data-a=back]').hidden,true)
 assert.equal(vm.runInContext('Object.keys(cats).length+Object.keys(nav).length===parts.length',ctx),true)
 assert(get('section').innerHTML.includes('class="poster"'))
 assert(get('#results').innerHTML.includes('&lt;script&gt;'))
 await click('explore')
 assert.equal(get('header [data-a=back]').hidden,false)
 assert(get('section').innerHTML.includes('id="compat"'))
 await click('detail',sample.id)
 assert(get('#versions').innerHTML.includes('app-v2-amd64.deb'))
 events.change({target:{id:'version',value:'2'}})
 await click('fav',sample.id)
 assert(state.prefs.wish[sample.id])
 await click('install','0')
 assert.equal(request.name,'app-v1-amd64.deb')
 assert.equal(request.tag,'v1')
 for(let v of ['jobs','settings','updates','wish','library','cats'])await click(v)
 console.log('Frontend logic passed')
})
assert(vm.runInContext("progress({status:'Downloading',bytes:51,total:100})",ctx).includes('51%'))
setImmediate(()=>setImmediate(()=>{
 const tools=get('controls'), task=get('#taskdemo'), list=get('#downloadList')
 task.dataset={}
 get('#emptyJobs').remove=()=>{}
 task.querySelector=q=>q==='.tools'?tools:get(q)
 get('.track i').style={}
 get('section').contains=n=>n===list
 state.jobs.demo={id:'demo',status:'Downloading',bytes:10,total:100}
 vm.runInContext('downloads()',ctx)
 assert(tools.innerHTML.includes('pause'))
 tools.innerHTML='same controls'
 state.jobs.demo.bytes=50
 vm.runInContext('downloads()',ctx)
 assert.equal(tools.innerHTML,'same controls')
 assert.equal(get('.track i').style.width,'50%')
 state.jobs.demo.status='Paused'
 vm.runInContext('downloads()',ctx)
 assert(tools.innerHTML.includes('resume'))
 console.log('Stable controls, icon provenance and pause state passed')
}))
assert(vm.runInContext("architectureMismatch('YoutubeDownloader.linux-arm64.zip','amd64')==='arm64'",ctx))
assert(vm.runInContext("!architectureMismatch('test-x86_64.deb','amd64')",ctx))
setImmediate(()=>setImmediate(()=>{
 assert(vm.runInContext("!tile('org/unknown').includes('<img')",ctx))
 assert(vm.runInContext("tile('laurent22/joplin').includes('raw.githubusercontent.com/laurent22/joplin/')",ctx))
 vm.runInContext('settings()',ctx)
 assert(get('section').innerHTML.includes('role="switch"'))
}))
setImmediate(()=>setImmediate(()=>{
 assert(vm.runInContext("gallery('![App](./screen.png) https://youtu.be/abcdef','org/project','main').includes('videoBox')",ctx))
 assert(vm.runInContext("!formatted('<script>alert(1)</script>').includes('<script>')",ctx))
 assert(vm.runInContext("formatted('> [!NOTE]\\n> hello **world**','o/r','main').includes('mdAlert note')",ctx))
 assert(vm.runInContext("formatted('[x](javascript:alert(1)) [y](https://example.org) [z](docs/a.md)','o/r','main')",ctx).includes('href="https://github.com/o/r/blob/main/docs/a.md"'))
 assert(!vm.runInContext("formatted('[x](javascript:alert(1))','o/r','main')",ctx).includes('javascript:'))
 assert(vm.runInContext("formatted('# Title\\n\\n- one\\n- two\\n\\nwrapped\\nline','o/r','main')",ctx).includes('<li dir="auto">one</li>'))
 assert(vm.runInContext("gallery('![a](./a.png) ![b](./b.png)','o/r','main')",ctx).includes('الصورة التالية'))
 assert(vm.runInContext("gallery('![preview](./preview.png)','org/test','main').includes('data-a=\"zoom\"')",ctx))
 assert(get('section').innerHTML.includes('data-a="purge"'))
 console.log('Gallery, settings and Markdown checks passed')
}))
setImmediate(()=>setImmediate(async()=>{
 assert.equal(vm.runInContext("releaseFacts([{beta:true,files:[]},{tag:'v2',files:[{score:3,name:'x.deb'},{score:1}]}]).best.name",ctx),'x.deb')
 assert.equal(vm.runInContext("releaseFacts([{files:[{score:2},{score:2}]}]).best",ctx),null)
 assert.equal(vm.runInContext("releaseFacts([{files:[{score:0}]}]).best",ctx),null)
 assert(vm.runInContext("placeholders().includes('skeletonGrid')",ctx))
 await click('explore')
 await click('pick','org/studio')
 assert.equal(vm.runInContext('compareSet.size',ctx),1)
 await click('clearPicks')
 assert.equal(vm.runInContext('compareSet.size',ctx),0)
 await click('filter','license|mit')
 assert.equal(vm.runInContext('license',ctx),'mit')
 await click('clearFilters')
 assert.equal(vm.runInContext('license',ctx),'')
 console.log('Comparison, stable versions, ambiguity, loading and filters passed')
}))

setImmediate(()=>setImmediate(async()=>{
 // Explore comes from the index; the Search API op is never used.
 assert(ops.includes('explore')&&!ops.includes('search'))
 // Versions tab design: candidate card, chips filter, labelled rows,
 // other-platform files last and marked, readable warning.
 vm.runInContext("item={id:'org/studio',branch:'main'};rels=[{tag:'v1',beta:false,date:'2026-12-18',notes:'n',files:[{name:'app_1_amd64.deb',size:150700000,downloads:122,digest:'sha256:x',score:6},{name:'App-1.dmg',size:334900000,downloads:137,digest:'sha256:y',score:0},{name:'App-1.exe',size:161600000,downloads:557,digest:null,score:0}]}];idx=0;rpage=1;versions()",ctx)
 const html=get('#versions').innerHTML
 assert(html.includes('الملف المرشّح لجهازك')&&html.includes('candidateInstall'))
 assert(html.includes('data-a="fileFilter"')&&!html.includes('id="fileType"'))
 assert(html.includes('مش لجهازك')&&html.indexOf('app_1_amd64.deb')<html.indexOf('App-1.dmg'))
 assert(html.includes('الحجم:')&&html.includes('التنزيلات:')&&html.includes('بصمة SHA256:'))
 assert(html.includes('installWarn')&&html.includes('صلاحيات الجذر'))
 assert(html.includes('الكود المصدري')&&html.includes('sourceBox'))
 // Internal confirmation dialog exists; no native confirm in sources.
 assert.equal(vm.runInContext("typeof window.askConfirm",ctx),'function')
 for(const f of ['ui.js','extras.js','updater.js']){
  const code=fs.readFileSync(f,'utf8')
  assert(!/(?<![A-Za-z])(window\.)?(confirm|alert|prompt)\s*\(/.test(code),f)
  assert(!code.includes('search/repositories'),f)
 }
 // Explicit job states and counters.
 assert.equal(vm.runInContext("statusLabel({status:'Installing'})",ctx),'جارٍ التثبيت')
 assert.equal(vm.runInContext("statusLabel({status:'Downloaded'})",ctx),'اكتمل التنزيل')
 assert.equal(vm.runInContext("statusLabel({status:'Done',result:'installed'})",ctx),'تم التثبيت ✓')
 assert.equal(vm.runInContext("ACTIVE_STATES.includes('Installing')&&!ACTIVE_STATES.includes('Interrupted')",ctx),true)
 console.log('Explore index, versions design, confirm dialog and job states passed')
}))

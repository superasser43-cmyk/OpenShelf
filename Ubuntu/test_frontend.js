const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert')
const elements={},events={}
function get(q){
 return elements[q]??={innerHTML:'',classList:{toggle(){},remove(){}},insertAdjacentHTML(pos,s){this.innerHTML+=s}}
}
const sample={id:'org/studio',desc:'<script>oops</script>',stars:44,topics:[],updated:'2026-12-12'}
const state={jobs:{},prefs:{},host:{system:'Ubuntu',arch:'amd64'},library:{}}
const responses={state,info:sample,search:[sample],readme:'Hello',releases:['v3','v2','v1'].map((tag,i)=>({tag,beta:!i,date:'2026',files:[{name:'app-'+tag+'-amd64.deb',size:45,downloads:3,score:2},{name:'arm64.deb',size:33,downloads:1,score:0}]}))}
let request
const ctx=vm.createContext({document:{querySelector:get,body:get('body'),addEventListener:(ev,fn)=>events[ev]=fn},window:{addEventListener(){}},location:{hash:'#session'},history:{replaceState(){}},sessionStorage:{},URL,scrollTo(){},setInterval(){},setTimeout(){},clearTimeout(){},confirm:()=>true,fetch:async(_,opts)=>{
 const d=JSON.parse(opts.body)
 if(d.op==='job')request=d
 if(d.op==='save')state.prefs=d.prefs
 return {ok:true,json:async()=>responses[d.op]||{}}
}})
vm.runInContext(fs.readFileSync('extras.js','utf8'),ctx)
vm.runInContext(fs.readFileSync('ui.js','utf8'),ctx)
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

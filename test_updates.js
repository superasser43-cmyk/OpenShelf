const assert=require('node:assert/strict'),vm=require('vm'),fs=require('fs')
const {decide,repoName}=require('./Ubuntu/updater.js')
const script=fs.readFileSync('Ubuntu/updater.js','utf8')
assert.equal(script,fs.readFileSync('Android/assets/updater.js','utf8'))
const repo='superasser43-cmyk/OpenShelf'
const row=(v,os,mandatory=false)=>{
 const name=os==='android'?'OpenShelf-Android-'+v+'.apk':'openshelf_'+v+'_all.deb'
 return {tag_name:'v'+v,draft:false,prerelease:false,body:mandatory?'release notes\n[mandatory]\n':'optional',assets:[{name,size:1300000,state:'uploaded',browser_download_url:'https://github.com/'+repo+'/releases/download/v'+v+'/'+name}]}
}
assert.equal(repoName('https://github.com/superasser43-cmyk/OpenShelf.git'),repo)
for(const s of ['../x','https://github.com.example/user/name','a/b/c','a/b?x','a/b#x'])assert.equal(repoName(s),'')
function element(){
 const sub={},children=[],attrs=new Set()
 return {dataset:{},children,appendChild(e){children.push(e)},setAttribute(k){attrs.add(k)},removeAttribute(k){attrs.delete(k)},hasAttribute:k=>attrs.has(k),querySelector:k=>sub[k]??=element(),focus(){},classList:{add(){},remove(){}}}
}
async function session(platform,state,rows){
 const body=element(),events={},page=element()
 body.appendChild(page)
 const document={body,createElement:element,getElementById:()=>null,addEventListener:(k,f)=>events[k]=f}
 const ctx=vm.createContext({document,window:{addEventListener(){}},AbortController,clearTimeout,setTimeout,setInterval(){},fetch:async url=>{
  assert.equal(url,'https://api.github.com/repos/'+repo+'/releases?per_page=100')
  if(!rows)throw Error('offline')
  return {ok:true,json:async()=>rows}
 }})
 const api=vm.runInContext(script+'\nShelfUpdate',ctx)
 let entered=0
 api.init({platform,version:'1.5.0',state,write:x=>state=x,enter:()=>entered++})
 await new Promise(r=>setImmediate(r))
 return {state,page,entered:()=>entered,panel:body.children[1],later:()=>events.click({target:{closest:()=>({dataset:{os:'later'}})}})}
}
;(async()=>{
 for(const os of ['android','ubuntu']){
  const wrong=row('9.0.0',os==='android'?'ubuntu':'android',true)
  const fake=row('7.0.0',os,true)
  fake.assets[0].browser_download_url='https://example.com/test.apk'
  const ignored=[wrong,fake,{...row('5.0.0',os,true),prerelease:true},{...row('6.0.0',os,true),draft:true},{...row('8.0.0',os,true),assets:[]}]
  assert.equal(decide(ignored,repo,os,'1.5.0').latest,null)
  const rows=[...ignored,row('1.10.0',os),row('1.9.0',os,true)]
  const d=decide(rows,repo,os,'1.5.0')
  assert.equal(d.latest.v,'1.10.0');assert.equal(d.floor,'1.9.0');assert(d.locked)
  assert(!decide(rows,repo,os,'1.9.0').locked)
  assert(decide([],repo,os,'1.5.0',d.floor).locked)
  assert.equal((await session(os,{},null)).entered(),1)
  assert.equal((await session(os,{repo},null)).entered(),1)
  const optional=await session(os,{repo},[row('1.6.0',os)])
  assert(!optional.panel.hidden);optional.later();assert.equal(optional.entered(),1)
  const forced=await session(os,{repo},rows)
  assert.equal(forced.state.floor,'1.9.0')
  assert(forced.page.hasAttribute('inert'));forced.later();assert.equal(forced.entered(),0)
  const offline=await session(os,forced.state,null)
  offline.later();assert.equal(offline.entered(),0);assert(!offline.panel.hidden)
  console.log(os,'policy, trust, skip, forced, cached offline and upgrade checks passed')
 }
})().catch(e=>{console.error(e);process.exitCode=1})

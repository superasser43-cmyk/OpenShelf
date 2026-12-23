// Shared self-update policy. Only the selected publisher's stable assets qualify.
const ShelfUpdate=(()=>{
 const pinned='superasser43-cmyk/OpenShelf' // OWNER/REPO for a publisher build
 const repoName=s=>{
  const v=String(s||'').trim().replace(/^https:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/i,'')
  return /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_-][\w.-]{0,99}$/i.test(v)?v:''
 }
 const version=/^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})$/
 function cmp(x,y){
  const a=x.split('.'),b=y.split('.')
  for(let i=0;i<3;i++)if(+a[i]!==+b[i])return +a[i]-b[i]
  return 0
 }
 function decide(rows,repo,platform,installed,old='0.0.0'){
  if(!Array.isArray(rows)||!repoName(repo))throw Error('تعذّر قراءة الإصدارات')
  let floor=version.test(old)?old:'0.0.0',latest=null
  for(const r of rows){
   if(!r||r.draft!==false||r.prerelease!==false||!Array.isArray(r.assets))continue
   const tag=String(r.tag_name),v=tag.replace(/^(?:android-|ubuntu-)?v?/i,'')
   if(!version.test(v)||(/^(android|ubuntu)-/i.test(tag)&&!tag.toLowerCase().startsWith(platform+'-')))continue
   const name=platform==='android'?'OpenShelf-Android-'+v+'.apk':'openshelf_'+v+'_all.deb'
   const url='https://github.com/'+repo+'/releases/download/'+tag+'/'+name
   const asset=r.assets.find(a=>a&&a.name===name&&a.state==='uploaded'&&a.size>0&&typeof a.browser_download_url==='string'&&a.browser_download_url.toLowerCase()===url.toLowerCase()&&a.browser_download_url.endsWith('/releases/download/'+tag+'/'+name))
   if(!asset)continue
   const body=String(r.body||'')
   if(/^\s*\[mandatory\]\s*$/im.test(body)&&cmp(v,floor)>0)floor=v
   if(cmp(v,installed)>0&&(!latest||cmp(v,latest.v)>0))
    latest={v,url:asset.browser_download_url,notes:body.replace(/^\s*\[mandatory\]\s*$/gim,'').trim().slice(0,550),size:asset.size}
  }
  if(latest&&cmp(latest.v,floor)<0)latest=null
  return {latest,floor,locked:cmp(installed,floor)<0}
 }
 if(typeof module!=='undefined'){module.exports={repoName,decide,cmp};return}
 let opt,state={},panel,busy=false,locked=false,last=0,started=false
 const get=id=>document.getElementById('os-'+id)
 const repo=()=>repoName(pinned||state.repo)
 function controls(){
  return '<div class="os-box"><b>'+ICO.refresh()+' تحديث OpenShelf · '+opt.version+'</b><p>مصدر التحديثات على GitHub</p><input id="os-source" dir="ltr" aria-label="مستودع التحديثات" placeholder="owner/OpenShelf" value="'+repo()+'" '+(pinned?'readonly':'')+'><button type="button" data-os="check">فحص الآن</button><p id="os-status" role="status">'+(repo()?(state.time?'آخر فحص ناجح '+new Date(state.time).toLocaleString('ar-EG'):'جاهز للفحص'):'اربط مستودع المطوّر لتفعيل التحديثات')+'</p></div>'
 }
 function status(s){if(get('status'))get('status').textContent=s}
 function close(){
  if(locked)return
  panel.hidden=true
  document.body.classList.remove('os-hold')
  for(const el of document.body.children)if(el.hasAttribute('data-os-inert')){el.removeAttribute('inert');el.removeAttribute('data-os-inert')}
  if(!started){started=true;opt.enter()}
 }
 function modal(title,msg,release,wait=false){
  document.body.classList.add('os-hold')
  for(const el of document.body.children)if(el!==panel&&!el.hasAttribute('inert')){el.setAttribute('inert','');el.setAttribute('data-os-inert','')}
  panel.hidden=false
  panel.innerHTML='<div class="os-window"><div class="os-mark">'+ICO.download()+'</div><small dir="ltr">OpenShelf · '+opt.version+'</small><h2></h2><p></p><pre dir="auto"></pre><div class="os-actions"></div></div>'
  panel.querySelector('h2').textContent=title
  panel.querySelector('p').textContent=msg
  const actions=panel.querySelector('.os-actions')
  function btn(label,op){
   const el=document.createElement('button');el.dataset.os=op;el.innerHTML=label;actions.appendChild(el)
  }
  if(release){
   panel.querySelector('pre').textContent=release.notes
   const link=document.createElement('a')
   link.href=opt.platform==='android'?'openshelf://get/'+release.url:release.url
   link.innerHTML=ICO.download()+' تنزيل '+release.v+' · '+(release.size/1048576).toFixed(1)+' MB'
   actions.appendChild(link)
   if(opt.platform==='android')btn(ICO.download()+' فتح تنزيلات النظام','downloads')
  }
  if(!wait){
   if(locked)btn(ICO.refresh()+' إعادة الفحص','retry')
   else btn(release?'لاحقًا':'متابعة','later')
   if(locked&&!release){const a=document.createElement('a');a.href='https://github.com/'+repo()+'/releases';a.textContent='صفحة الإصدارات';actions.appendChild(a)}
  }
  panel.tabIndex=-1;panel.focus()
 }
 async function check(manual=false,source=repo()){
  if(busy)return
  if(!source){status('أدخل رابط مستودع GitHub صحيحًا');close();return}
  busy=true;last=Date.now()
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8500)
  status('جارٍ فحص الإصدارات…')
  if(!started||locked)modal('فحص تحديثات OpenShelf',source,null,true)
  try{
   const res=await fetch('https://api.github.com/repos/'+source+'/releases?per_page=100',{signal:controller.signal,credentials:'omit',cache:'no-store',redirect:'error'})
   if(!res.ok)throw Error('GitHub '+res.status)
   const next=decide(await res.json(),source,opt.platform,opt.version,source===state.repo?state.floor:undefined)
   locked=next.locked
   state={repo:source,floor:next.floor,time:Date.now()}
   await opt.write(state)
   if(get('source'))get('source').value=source
   const r=next.latest
   if(locked)modal('التحديث مطلوب','الحد الأدنى '+state.floor+' · ثبّت التحديث ثم أعد فتح المتجر. المصدر '+source,r)
   else if(r)modal('تحديث جديد متاح','يمكنك تثبيت التحديث الآن أو الاستمرار بالإصدار الحالي. المصدر '+source,r)
   else close()
   status(r?'متاح '+r.v:'لم نجد إصدارًا أحدث متوافقًا في هذا المستودع')
  }catch(e){
   const msg='تعذّر الفحص. راجع الرابط والاتصال وحدود طلبات GitHub.'
   status(msg)
   if(locked)modal('التحديث مطلوب',msg+' الحد الأدنى '+state.floor)
   else if(!started||manual)close()
  }finally{busy=false;clearTimeout(timer)}
 }
 function init(config){
  opt=config;state=config.state||{}
  locked=repo()===state.repo&&version.test(state.floor)&&cmp(opt.version,state.floor)<0
  panel=document.createElement('div');panel.id='os-modal';panel.hidden=true
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true')
  document.body.appendChild(panel)
  document.addEventListener('click',async e=>{
   const btn=e.target.closest('[data-os]')
   if(!btn)return
   const a=btn.dataset.os
   if(a==='later')close()
   if(a==='downloads')location.href='openshelf://downloads'
   if(a==='retry')check(true)
   if(a==='check'&&!locked&&!busy){
    const s=repoName(pinned||get('source').value)
    if(!s)return status('اكتب المالك واسم المستودع مثل owner/OpenShelf')
    if(s!==repo()&&!(await window.askConfirm({title:'تغيير مصدر التحديثات؟',body:'<p>هتثق في <bdi dir="ltr">'+s+'</bdi> كمصدر لتحديثات OpenShelf؟ الناشر ده يقدر يفرض تحديث يمنع فتح المتجر.</p>',confirmLabel:'أثق في المصدر',danger:true})))return
    check(true,s)
   }
  })
  window.addEventListener('keydown',e=>{
   if(!panel.hidden){
    if(e.key==='Escape'&&!busy)close()
    if(!['Tab','Enter',' '].includes(e.key))e.preventDefault()
    e.stopImmediatePropagation()
   }
  },true)
  function periodic(){if(repo()&&!document.hidden&&panel.hidden&&Date.now()-last>=21600000)check()}
  document.addEventListener('visibilitychange',periodic)
  window.addEventListener('online',()=>{if(locked||(!document.hidden&&panel.hidden&&Date.now()-last>60000&&repo()))check()})
  setInterval(periodic,60000)
  check()
 }
 return {init,controls,back(){if(panel&&!panel.hidden){if(!locked&&!busy)close();else location.href='openshelf://exit';return true}return false}}
})()

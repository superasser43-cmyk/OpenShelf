'use strict'
const $=s=>document.querySelector(s),main=$('main')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const opts=JSON.parse(localStorage.getItem('shelf1')||'{}')
const pref={fav:{},watch:{},downloads:[],reviews:{},recent:[],...opts}
function save(){localStorage.setItem('shelf1',JSON.stringify(pref))}
const labels={home:'الرئيسية',search:'استكشف',library:'مكتبتي',jobs:'التنزيلات',wish:'المفضلة'}
const settingIcon={light:'spark',still:'layers',hide:'shield',private:'close',manual:'refresh'}
const navPaths=['M4 10.6 12 4l8 6.6V20a1 1 0 0 1-1 1h-4.6v-6.2H9.6V21H5a1 1 0 0 1-1-1Z','M20.4 12a8.4 8.4 0 1 1-16.8 0 8.4 8.4 0 0 1 16.8 0ZM15.4 8.6l-2 4.8-4.8 2 2-4.8Z','M5 4.8h9.4A2.6 2.6 0 0 1 17 7.4V20H7.6A2.6 2.6 0 0 1 5 17.4ZM8.6 4.8V20','M12 4.2v9.6m0 0 3.8-3.8M12 13.8 8.2 10M5 19.4h14','M12 20.3S4 15.4 4 9.9A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 8 2.8c0 5.5-8 10.4-8 10.4Z']
const apps=[
 ['localsend/localsend','مشاركة الملفات بين أجهزتك عبر الشبكة المحلية'],
 ['FossifyOrg/Gallery','تصفّح الصور والفيديو وتنظيم الألبومات'],
 ['TeamNewPipe/NewPipe','مشاهدة الفيديوهات من تطبيق مفتوح المصدر'],
 ['KDE/kdeconnect-android','اربط الهاتف بسطح المكتب'],
 ['AntennaPod/AntennaPod','تابع حلقات البودكاست'],
 ['FossifyOrg/File-Manager','إدارة ملفات الهاتف'],
 ['bitwarden/android','إدارة كلمات المرور'],
 ['OrganicMaps/organicmaps','خرائط وملاحة بدون إنترنت'],
 ['FossifyOrg/Calendar','تقويم وتنظيم المواعيد'],
 ['FossifyOrg/Music-Player','مشغّل الموسيقى'],
 ['termux/termux-app','بيئة طرفية لأندرويد'],
 ['syncthing-fork/syncthing-android','مزامنة الملفات']
].map(([id,desc])=>({id,desc}))
const topics={'صور':'gallery','ملفات':'file-manager','موسيقى':'music-player','فيديو':'video-player','متصفح':'browser','إنتاجية':'productivity','ألعاب':'game','ملاحظات':'notes','خرائط':'maps','تعليم':'education','خصوصية':'privacy'}
const catalog=new Map(apps.map(x=>[x.id,x])),picked=new Map(),cache=new Map()
let page='',seq=0,stack=[],timer,current,versions=[],assetList=[],more=null,order='stars',query='',releasePage=1
const cpu='__CPU__'
function abi(x){
 if(/arm64|aarch64/i.test(x))return 'arm64-v8a'
 if(/armv7|armeabi|arm32/i.test(x))return 'armeabi-v7a'
 if(/x86[_-]64|amd64|x64/i.test(x))return 'x86_64'
 if(/x86|i686/i.test(x))return 'x86'
 return ''
}
function rank(n,arch=abi(cpu)){
 if(!/\.apk$/i.test(n)||/debug|unsigned|split|config[._-]|testonly|nightly|instrumentation/i.test(n))return 0
 const target=abi(n)
 if(target)return target===arch?3:0
 return /universal|all[-_.]?abi|noarch/i.test(n)?2:0
}
function best(files,arch=abi(cpu)){
 const list=files.map(f=>[rank(f.name,arch),f]).filter(x=>x[0]).sort((a,b)=>b[0]-a[0])
 return list.length&&list[0][0]!==list[1]?.[0]?list[0][1]:null
}
function valid(r){return /^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(r)}
function validFile(u,r){try{const x=new URL(u);return valid(r)&&x.origin==='https://github.com'&&!x.username&&!x.password&&x.pathname.toLowerCase().startsWith('/'+r.toLowerCase()+'/releases/download/')}catch{return false}}
function say(s){clearTimeout(timer);$('aside').textContent=s;$('aside').className='show';timer=setTimeout(()=>$('aside').className='',3600)}
const button=(a,t,v='',c='')=>`<button data-a="${a}" data-v="${esc(v)}" class="${c}">${t}</button>`
const loading='<div role="status" aria-label="تحميل">'+('<div class="skel"></div>').repeat(3)+'</div>'
function theme(){document.body.classList.toggle('light',!!pref.light);document.body.classList.toggle('still',!!pref.still)}
function githubError(res){
 // Only single-project details/releases use the GitHub API now; explore
 // runs on the store index and cannot hit this limit.
 const limited=[403,429].includes(res.status)&&(res.headers?.get('x-ratelimit-remaining')==='0'||res.headers?.get('retry-after')||res.status===429)
 if(limited){
  const retry=Number(res.headers?.get('retry-after')),reset=Number(res.headers?.get('x-ratelimit-reset'))
  const stamp=retry?Date.now()+retry*1000:reset?reset*1000:0
  const when=stamp?' جرّب تاني بعد حوالي الساعة '+new Date(stamp).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'})+'.':' جرّب تاني بعد شوية.'
  return 'وصلنا لحد طلبات GitHub المؤقت لبيانات المشروع ده.'+when+' الاستكشاف والبحث شغالين عادي من فهرس المتجر.'
 }
 if(res.status===404)return 'المشروع ده مش موجود على GitHub أو بقى خاص.'
 return 'GitHub رد بخطأ '+res.status+'، جرّب تاني بعد شوية.'
}
async function api(path){
 const old=cache.get(path)
 if(old&&Date.now()<old.until)return old.data
 const controller=new AbortController(),end=setTimeout(()=>controller.abort(),18000)
 try{
 const res=await fetch('https://api.github.com/'+path,{credentials:'omit',signal:controller.signal})
 if(!res.ok)throw Error(githubError(res))
 const data=await res.json()
 if(cache.size>=32)cache.delete(cache.keys().next().value)
 cache.set(path,{until:Date.now()+300000,data});return data
 }finally{clearTimeout(end)}
}
const icon=r=>`<div class="icon">‹/›${pref.hide?'':`<img loading="lazy" decoding="async" width="52" height="52" class="avatar" alt="صورة الناشر" src="https://avatars.githubusercontent.com/${esc(r.split('/')[0])}?size=100">`}</div>`
document.addEventListener('load',e=>{if(e.target.className==='avatar')e.target.parentElement.classList.add('publisher')},true)
document.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.remove()},true)
function item(m){return {id:m.full_name,desc:m.description,stars:m.stargazers_count,license:m.license?.spdx_id,archived:m.archived,branch:m.default_branch,pushed:m.pushed_at,topics:m.topics||[],language:m.language,created:m.created_at}}
function card(x){
 catalog.set(x.id,x)
 const [owner,name]=x.id.split('/')
 return `<article class="app card" data-a="detail" data-v="${esc(x.id)}"><div class="row">${icon(x.id)}<div class="identity"><b dir="ltr">${esc(name)}</b><small dir="ltr">${esc(owner)}</small></div>${button('fav',ICO.heart(!!pref.fav[x.id]),x.id,'heart'+(pref.fav[x.id]?' on':''))}</div>
 <p dir="auto">${esc(x.desc||x.id)}</p><footer><small class="mint">${x.stars!=null?ICO.star(true)+' '+x.stars.toLocaleString('en'):'GitHub'} ${esc(x.license)}</small>${button('pick',picked.has(x.id)?ICO.check()+' محدد':ICO.plus()+' مقارنة',x.id)}</footer></article>`
}
const grid=xs=>'<div class="grid">'+xs.map(card).join('')+'</div>'
const chips=()=>'<div class="strip">'+Object.entries(topics).map(([k,v])=>button('search',k,'topic:'+v)).join('')+'</div>'
// Explore/search run on a ready-made index built server-side by the
// OpenShelf repository workflow (tools/build_explore_index.py), downloaded
// as one static file.  No account, password or token is involved, the index
// is public descriptive metadata only, and nothing in it is executed.
// Listing in the index is not a safety guarantee for any project.
const EXPLORE_URL='https://raw.githubusercontent.com/superasser43-cmyk/OpenShelf/HEAD/explore-index.json'
let exploreCache=null
function validIndex(d){return d&&d.version===1&&Array.isArray(d.items)&&d.items.length>=50&&Array.isArray(d.categories)&&d.categories.length>=10}
async function exploreIndex(){
 if(exploreCache&&Date.now()-exploreCache.at<12*3600000)return exploreCache.data
 let saved=null
 try{saved=JSON.parse(localStorage.getItem('exploreIndex')||'null')}catch{}
 if(saved&&validIndex(saved.data)&&Date.now()-saved.at<12*3600000){exploreCache=saved;return saved.data}
 try{
  const controller=new AbortController(),end=setTimeout(()=>controller.abort(),15000)
  try{
   const res=await fetch(EXPLORE_URL,{credentials:'omit',signal:controller.signal})
   if(!res.ok)throw Error('index '+res.status)
   const data=await res.json()
   if(!validIndex(data))throw Error('index incomplete')
   exploreCache={at:Date.now(),data}
   try{localStorage.setItem('exploreIndex',JSON.stringify(exploreCache))}catch{}
   return data
  }finally{clearTimeout(end)}
 }catch(e){
  // A failed refresh keeps the last good saved/bundled index; its
  // generation date is shown in the UI, never passed off as live search.
  if(saved&&validIndex(saved.data)){exploreCache=saved;return saved.data}
  if(typeof window!=='undefined'&&validIndex(window.__EXPLORE_INDEX__))return window.__EXPLORE_INDEX__
  throw Error('فهرس الاستكشاف مش متاح دلوقتي، راجع الاتصال وجرّب تاني.')
 }
}
function exploreSearch(index,q,sortOrder){
 const wanted=[],words=[]
 for(const token of String(q||'').split(/\s+/).filter(Boolean)){
  const low=token.toLowerCase()
  if(low.startsWith('topic:'))wanted.push(low.slice(6))
  else if(low!=='android'&&low!=='archived:false'&&low!=='fork:false')words.push(low)
 }
 const rows=index.items.filter(x=>{
  if(!(x.platforms||[]).includes('android'))return false
  if(wanted.some(t=>!(x.categories||[]).includes(t)&&!(x.topics||[]).includes(t)))return false
  if(words.length){
   const hay=[x.id,x.desc||'',x.language||'',(x.topics||[]).join(' '),(x.categories||[]).join(' ')].join(' ').toLowerCase()
   if(!words.every(w=>hay.includes(w)))return false
  }
  return true
 }).map(x=>({...x,pushed:x.updated}))
 rows.sort(sortOrder==='updated'
  ?(a,b)=>String(b.pushed||'').localeCompare(String(a.pushed||''))||b.stars-a.stars
  :(a,b)=>b.stars-a.stars||a.id.localeCompare(b.id))
 return rows
}
function feed(q,id){
 let rows=null,shown=0,busy=false
 more=async()=>{
 if(busy||id!==seq)return
 busy=true
 const tail=$('#more')
 tail.innerHTML=rows===null?loading:'جارٍ عرض المزيد…'
 try{
 if(rows===null){
  const index=await exploreIndex()
  if(id!==seq)return
  rows=exploreSearch(index,q,order)
  const meta=$('#indexMeta')
  if(meta&&index.generated_at)meta.textContent='من فهرس المتجر المحدّث '+String(index.generated_at).slice(0,10)+' · وجود المشروع في الفهرس مش ضمان أمان، راجعه قبل التثبيت'
 }
 const xs=rows.slice(shown,shown+48);shown+=xs.length
 $('#results').insertAdjacentHTML('beforeend',xs.map(card).join(''))
 tail.innerHTML=shown<rows.length?button('more','المزيد'):(rows.length?'نهاية النتائج':'لا توجد نتائج في فهرس المتجر للبحث ده')
 if(shown>=rows.length)more=null
 }catch(e){if(id===seq)tail.innerHTML=esc(e.message)+' '+button('more','إعادة المحاولة')}
 busy=false
 }
 more()
}

// Internal Arabic RTL confirmation dialog.  Replaces every native
// window.confirm/alert/prompt so no "JavaScript - http://127.0.0.1"
// browser dialog can ever appear.  Esc and backdrop click cancel, focus is
// trapped inside, and dangerous actions start focused on «إلغاء».
function askConfirm({title,body='',confirmLabel='تأكيد',cancelLabel='إلغاء',danger=false,icon=''}={}){
 return new Promise(resolve=>{
 const dlg=document.createElement('dialog')
 dlg.className='confirmDialog'+(danger?' danger':'')
 dlg.setAttribute('aria-label',title)
 dlg.innerHTML=`<div class="confirmHead">${icon}<h2>${esc(title)}</h2></div><div class="confirmBody">${body}</div><div class="confirmActions"><button type="button" class="plain" data-confirm="cancel">${esc(cancelLabel)}</button><button type="button" class="${danger?'dangerBtn':'primary'}" data-confirm="ok">${esc(confirmLabel)}</button></div>`
 document.body.append(dlg)
 let done=false
 const finish=value=>{if(done)return;done=true;try{dlg.close()}catch{}dlg.remove();resolve(value)}
 dlg.addEventListener('click',e=>{
  const btn=e.target.closest?.('[data-confirm]')
  if(btn)return finish(btn.dataset.confirm==='ok')
  if(e.target===dlg)finish(false)
 })
 dlg.addEventListener('cancel',e=>{e.preventDefault();finish(false)})
 dlg.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();finish(false);return}
  if(e.key!=='Tab')return
  const btns=[...dlg.querySelectorAll('button')]
  if(!btns.length)return
  const first=btns[0],last=btns[btns.length-1]
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
 })
 if(dlg.showModal)dlg.showModal();else dlg.setAttribute('open','')
 const cancel=dlg.querySelector('[data-confirm=cancel]'),ok=dlg.querySelector('[data-confirm=ok]')
 ;(danger?cancel:ok)?.focus?.()
 })
}
if(typeof window!=='undefined')window.askConfirm=askConfirm

function bars(){
 const rows=Object.entries(labels),nav=$('nav')
 // Build the bar once so the highlight slides between tabs instead of being
 // re-created (and jumping) on every navigation.
 if(nav.dataset.built!=='1'){
  nav.innerHTML='<i class="navInd" aria-hidden="true"></i>'+rows.map(([k,v],i)=>button(k,`<i class="navIco"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${navPaths[i]}"/></svg></i><i class="navTxt">${v}</i>`,'')).join('')
  nav.dataset.built='1'
  nav.style.setProperty('--n',String(rows.length))
 }
 for(const b of nav.querySelectorAll('button'))b.classList.toggle('on',b.dataset.a===page)
 const at=rows.findIndex(([k])=>k===page)
 nav.classList.toggle('noTab',at<0)
 if(at>=0)nav.style.setProperty('--i',String(at))
 $('#back').hidden=stack.length<2
}
function selection(){
 const x=$('#compare')
 if(!x)return
 x.hidden=!picked.size
 x.innerHTML=button('compare','قارن المشاريع ('+picked.size+')','','primary')+button('clear','إلغاء')
}
async function go(a,v='',push=true){
 if(push){stack.push([a,v]);if(stack.length>40)stack.shift()}
 page=a;const id=++seq;more=null;bars();scrollTo(0,0)
 const tray='<div class="row" id="compare" hidden></div>'
 try{
 if(a==='home'){
 $('form input').value=''
 main.innerHTML=`<div class="hero"><i></i><i></i><small>OPEN SHELF   /   ANDROID</small><h1>شاركها في لحظة</h1><p>انقل ملفاتك بين الموبايل وأوبونتو مع LocalSend.</p>${button('detail','استكشف التطبيق',apps[0].id)}</div>${chips()}${tray}<h2>اختيارات لأندرويد</h2>${grid(apps.slice(0,6))}${pref.recent.length?'<h2>شاهدتها مؤخرًا</h2>'+grid(pref.recent.slice(0,3)):''}<h2>أدوات أخرى</h2>${grid(apps.slice(6))}${button('search','استكشف GitHub')}</div>`
 }
 if(a==='search'){
 query=v
 let q=v
 for(const [k,t] of Object.entries(topics))if(v.includes(k)){q='topic:'+t;break}
 main.innerHTML=`<div class="between"><h2>${esc(v||'استكشف')}</h2><select id="order"><option value="stars">الأكثر نجومًا</option><option value="updated">آخر تحديث</option></select></div>${chips()}<p class="muted" id="indexMeta"></p>${tray}<div class="grid" id="results"></div><div class="panel" id="more"></div>`
 $('#order').value=order;feed(q,id)
 }
 if(a==='detail'){main.innerHTML=loading;await details(v,id)}
 if(a==='wish')main.innerHTML='<h2>المفضلة</h2>'+tray+(Object.keys(pref.fav).length?grid(Object.values(pref.fav)):'اضغط على القلب لحفظ تطبيق.')
 if(a==='jobs')main.innerHTML=`<h2>طلبات التنزيل</h2><div class="between">${button('downloads',ICO.download()+' فتح تنزيلات النظام','','primary')}${button('erase',ICO.trash()+' مسح السجل')}</div><p class="muted">تابع حالة التنزيل وافتح ملف APK من تنزيلات أندرويد. السجل يعرض الطلبات فقط. لإلغاء تثبيت تطبيق بكل بياناته: إعدادات أندرويد ← التطبيقات ← اختر التطبيق ← إلغاء التثبيت، والنظام نفسه بيمسح بياناته وكاشه.</p>${pref.downloads.map((d,i)=>`<div class="panel"><b dir="ltr">${esc(d.name)}</b><p>${esc(d.r)} · ${esc(d.date)}</p><div class="row">${button('detail','الإصدارات',d.r)}${button('forget','حذف السجل',i)}</div></div>`).join('')}`
 if(a==='library'){
 main.innerHTML=`<h2>مكتبتي</h2><p class="muted">مشاريع تتابعها يدويًا. لا نفحص التطبيقات المثبّتة على هاتفك.</p>${button('updates',ICO.refresh()+' فحص الإصدارات')}<div id="checks"></div>${tray}${grid(Object.values(pref.watch))}`
 }
 if(a==='settings')settings()
 if(a==='compare')await comparison(id)
 selection()
 }catch(e){if(id===seq){main.innerHTML='<div class="panel">'+esc(e.message)+' '+button('retry','إعادة المحاولة')+'</div>';Sound.play('error')}}
}

const releases=(r,n=1)=>api('repos/'+r+'/releases?per_page=12&page='+n)
async function details(r,id){
 if(!valid(r))throw Error('رابط المستودع غير صحيح')
 const [m,list]=await Promise.all([api('repos/'+r),releases(r)])
 if(id!==seq)return
 current=item(m);versions=list;releasePage=1;catalog.set(current.id,current)
 if(!pref.private){pref.recent=[current,...pref.recent.filter(x=>x.id!==current.id)].slice(0,10);save()}
 const review=pref.reviews[current.id]||{}
 main.innerHTML=`<div class="panel appHero"><div class="row">${icon(current.id)}<div class="identity"><b dir="ltr">${esc(current.id.split('/')[1])}</b><small dir="ltr">${esc(current.id)}</small></div>${button('fav',ICO.heart(!!pref.fav[current.id]),current.id,'heart'+(pref.fav[current.id]?' on':''))}</div><p class="heroDesc" dir="auto">${esc(current.desc||'لا يوجد وصف من الناشر لهذا المشروع.')}</p><div class="metaChips"><span>${ICO.star(true)} ${current.stars} نجمة</span><span>الرخصة: ${esc(current.license||'غير محددة')}</span><span>آخر تحديث: ${esc(current.pushed?.slice(0,10)||'غير معروف')}</span><span>جهازك: ${esc(abi(cpu)||cpu)}</span></div>${current.archived?'<p class="bad">المشروع مؤرشف</p>':''}<div class="strip">${button('watch',ICO.clock()+(pref.watch[current.id]?' إلغاء المتابعة':' متابعة الإصدار'),current.id)}${button('github',ICO.external()+' GitHub',current.id)}${button('pick',picked.has(current.id)?ICO.check()+' محدد':ICO.plus()+' مقارنة',current.id)}</div><div id="compare" class="row"></div></div>
 <div id="versions" class="panel"></div>
 <div class="panel" id="read">${button('read','عرض الوصف والصور')}</div>
 <div class="panel"><b>تقييمي الخاص</b><div class="strip" id="stars" dir="ltr">${[1,2,3,4,5].map(n=>button('star',ICO.star(n<=review.score),n,n<=review.score?'on':'')).join('')}</div><textarea maxlength="800" placeholder="اكتب تعليقك">${esc(review.note)}</textarea>${button('review','حفظ التقييم')}</div>
 <h2>اكتشف أيضًا</h2>${grid(apps.filter(x=>x.id!==current.id).slice(0,3))}`
 renderRelease(Math.max(0,list.findIndex(x=>!x.prerelease)))
}
function fileKind(name){
 const n=name.toLowerCase()
 if(n.endsWith('.apk'))return{label:'APK',platform:'android',badge:'حزمة أندرويد'}
 if(/\.(dmg|pkg)$/.test(n))return{label:'DMG',platform:'macos',badge:'macOS · مش لجهازك'}
 if(/\.(exe|msi)$/.test(n))return{label:'EXE',platform:'windows',badge:'Windows · مش لجهازك'}
 if(/\.(deb|appimage|rpm)$/.test(n))return{label:n.endsWith('.deb')?'DEB':'Linux',platform:'linux',badge:'لينكس · مش لجهازك'}
 if(/\.(zip|tar\.gz|tgz|7z)$/.test(n))return{label:'أرشيف',platform:'archive',badge:'ملف مضغوط'}
 return{label:'ملف',platform:'other',badge:'نوع غير مؤكد'}
}
function renderRelease(i){
 const release=versions[i],r=current.id
 assetList=release?.assets||[]
 const target=best(assetList)
 const file=f=>{
 const kind=fileKind(f.name),apk=kind.platform==='android',n=assetList.indexOf(f)
 const arch=abi(f.name),mismatch=apk&&arch&&arch!==abi(cpu)
 const badges=[`<span class="badge ${apk?'ok':'off'}">${kind.badge}</span>`]
 if(apk)badges.push(`<span class="badge ${mismatch?'warnBadge':'ok'}">${mismatch?'معمارية مختلفة: '+esc(arch):'معمارية: '+esc(arch||'عام أو غير محدد')}</span>`)
 if(f===target)badges.push('<span class="badge ok">المرشّح</span>')
 return `<div class="file fileRow ${f===target?'best':''} ${apk?'':'notForDevice'}"><span class="fileKind" aria-hidden="true">${esc(kind.label)}</span><div class="fileMain">${f===target?'<small class="mint candidateLabel">الملف المرشّح لجهازك</small>':''}<b dir="ltr">${esc(f.name)}</b><div class="fileBadges">${badges.join('')}</div><p class="fileMeta"><span>الحجم: <bdi>${(f.size/1048576).toFixed(1)} MB</bdi></span><span>التنزيلات: <bdi>${f.download_count}</bdi></span><span>بصمة SHA256: ${f.digest?'متوفرة من الناشر':'غير متوفرة'}</span></p>${f===target?'<p class="candidateWhy">اتّرشح لأن اسمه يطابق معمارية جهازك ('+esc(abi(cpu)||cpu)+'). الترشيح من اسم الملف بس، راجع الناشر قبل التثبيت.</p>':''}${button('get',ICO.download()+(apk?' تنزيل APK':' تنزيل'),n,f===target?'primary':'')}${f.digest?'<details><summary>بصمة الناشر على GitHub</summary><pre dir="ltr">'+esc(f.digest)+'</pre></details>':''}</div></div>`
 }
 const apks=assetList.filter(f=>/\.apk$/i.test(f.name)&&f!==target)
 const others=assetList.filter(f=>!/\.apk$/i.test(f.name))
 $('#versions').innerHTML=`<b>الإصدارات والملفات</b><p class="muted">معمارية جهازك: <bdi>${esc(abi(cpu)||cpu)}</bdi></p>
 ${release?`<div class="row"><select id="version" dir="ltr" aria-label="اختيار الإصدار">${versions.map((v,j)=>`<option value="${j}" ${i===j?'selected':''}>${esc(v.tag_name)}${v.prerelease?' (تجريبي)':''}</option>`).join('')}</select>
 ${versions.length===releasePage*12?button('older','إصدارات أقدم'):''}</div>
 <details><summary>سجل التغييرات</summary><pre dir="auto">${esc(release.body||'')}</pre></details>
 ${target?file(target):'<p class="bad">لا يوجد اختيار تلقائي مؤكد لهذا الإصدار. راجع المعمارية يدويًا من القائمة.</p>'}${apks.map(file).join('')}
 ${others.length?`<details><summary>ملفات مش لأندرويد (${others.length})</summary>${others.map(file).join('')}</details>`:''}`:'<p>لا توجد إصدارات منشورة.</p>'}
 <div class="sourceBox"><b>الكود المصدري</b><p class="muted">نسخة الكود كما نشرها صاحب المشروع، مش ملف تثبيت جاهز.</p>${button('source',ICO.download()+' تنزيل الكود ZIP',release?.tag_name||current.branch)}</div>
 <p class="installWarn"><b>تنبيه قبل التثبيت:</b> راجع المطوّر والإصدار وصلاحيات الحزمة قبل التثبيت. التطبيق يعرض البصمة المعلنة فقط، ولا يثبّت حزمًا تلقائيًا، ووجود المشروع في فهرس المتجر مش ضمان أمان.</p>`
}
function mdInline(text,r,branch){
 let s=esc(text)
 s=s.replace(/`([^`]+)`/g,'<code>$1</code>')
 s=s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,(m,label,url)=>{
  let href=''
  if(/^https:\/\//i.test(url))href=url
  else if(r&&!/^(?:[a-z]+:|\/\/|#)/i.test(url))href='https://github.com/'+r+'/blob/'+(branch||'HEAD')+'/'+url.replace(/^\.\//,'')
  return href?'<a href="'+href+'" dir="auto">'+label+'</a>':label
 })
 s=s.replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<i>$2</i>')
 return s
}
const MD_ALERTS={NOTE:'ملحوظة',TIP:'نصيحة',IMPORTANT:'مهم',WARNING:'تحذير',CAUTION:'تنبيه'}
function formattedMd(md,r,branch){
 const lines=String(md||'').replace(/\r/g,'').split('\n').slice(0,600)
 const out=[];let para=[],list=null,quote=[],code=null
 const flushPara=()=>{if(para.length){out.push('<p dir="auto">'+mdInline(para.join(' '),r,branch)+'</p>');para=[]}}
 const flushList=()=>{if(list){out.push('<'+list.tag+'>'+list.items.map(x=>'<li dir="auto">'+mdInline(x,r,branch)+'</li>').join('')+'</'+list.tag+'>');list=null}}
 const flushQuote=()=>{
  if(!quote.length)return
  const first=quote[0].match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i)
  if(first){
   const body=[first[2],...quote.slice(1)].filter(Boolean).join(' ')
   out.push('<div class="mdAlert '+first[1].toLowerCase()+'" dir="auto"><b>'+MD_ALERTS[first[1].toUpperCase()]+'</b>'+(body?'<p dir="auto">'+mdInline(body,r,branch)+'</p>':'')+'</div>')
  }else out.push('<blockquote dir="auto">'+quote.map(x=>'<p dir="auto">'+mdInline(x,r,branch)+'</p>').join('')+'</blockquote>')
  quote=[]
 }
 const flush=()=>{flushPara();flushList();flushQuote()}
 for(let i=0;i<lines.length;i++){
  let line=lines[i].replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/<\/?[a-z][^>]*>/gi,'')
  const t=line.trim()
  if(code!==null){
   if(/^```/.test(t)){out.push('<pre dir="ltr"><code>'+esc(code.join('\n'))+'</code></pre>');code=null}
   else code.push(lines[i])
   continue
  }
  if(/^```/.test(t)){flush();code=[];continue}
  if(!t){flush();continue}
  if(/^([-*_])(\s*\1){2,}$/.test(t)){flush();out.push('<hr>');continue}
  const h=t.match(/^(#{1,6})\s+(.*)$/)
  if(h){flush();const lvl=Math.min(3+h[1].length-1,5);out.push('<h'+lvl+' dir="auto">'+mdInline(h[2].replace(/\s+#*$/,''),r,branch)+'</h'+lvl+'>');continue}
  if(/^(=+|-+)$/.test(t)&&para.length){const text=para.join(' ');para=[];flushList();flushQuote();out.push('<h3 dir="auto">'+mdInline(text,r,branch)+'</h3>');continue}
  if(/^>\s?/.test(t)){flushPara();flushList();quote.push(t.replace(/^>\s?/,''));continue}
  if(t.startsWith('|')&&/^\|?[\s:|-]+\|?$/.test((lines[i+1]||'').trim())&&(lines[i+1]||'').includes('-')){
   flush()
   const cells=x=>x.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim())
   const head=cells(t);i+=2;const rows=[]
   while(i<lines.length&&lines[i].trim().startsWith('|'))rows.push(cells(lines[i++]))
   i--
   out.push('<div class="mdTable"><table><thead><tr>'+head.map(c=>'<th dir="auto">'+mdInline(c,r,branch)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+head.map((_,j)=>'<td dir="auto">'+mdInline(row[j]||'',r,branch)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>')
   continue
  }
  const li=t.match(/^[-*+]\s+(.*)$/),ol=t.match(/^\d+[.)]\s+(.*)$/)
  if(li||ol){
   flushPara();flushQuote()
   const tag=ol?'ol':'ul'
   if(!list||list.tag!==tag){flushList();list={tag,items:[]}}
   list.items.push((li||ol)[1].replace(/^\[[ xX]\]\s*/,''))
   continue
  }
  flushList();flushQuote();para.push(t)
 }
 if(code!==null)out.push('<pre dir="ltr"><code>'+esc(code.join('\n'))+'</code></pre>')
 flush()
 return out.join('')
}
async function readme(){
 const r=current.id,id=seq
 const res=await api('repos/'+r+'/readme')
 if(id!==seq)return
 const text=new TextDecoder().decode(Uint8Array.from(atob(res.content),c=>c.charCodeAt(0))).slice(0,60000)
 let media=''
 for(const x of [...text.matchAll(/!\[[^\]]*\]\(([^ )]+)|<img[^>]+src=["']([^"']+)/gi)].slice(0,15)){
 try{const u=new URL(x[1]||x[2],'https://raw.githubusercontent.com/'+r+'/HEAD/')
 if(u.protocol!=='https:'||!['raw.githubusercontent.com','user-images.githubusercontent.com','github.com'].includes(u.hostname)||/badge|shield/i.test(u.href))continue
 media+=`<img loading="lazy" decoding="async" alt="" src="${esc(u.href)}">`
 }catch{}
 }
 $('#read').innerHTML='<div class="between"><b>من صفحة المشروع</b>'+button('github',ICO.external()+' README على GitHub',current.id)+'</div>'+(media?'<div class="strip gallery">'+media+'</div>':'')+'<div class="readText">'+formattedMd(text,current.id,current.branch)+'</div><details><summary>عرض نص README الخام</summary><pre dir="auto">'+esc(text)+'</pre></details>'
}
async function comparison(id){
 main.innerHTML=loading
 const xs=await Promise.all([...picked.values()].map(async x=>{
 try{
 const list=await releases(x.id),v=list.find(a=>!a.prerelease),f=best(v?.assets||[])
 return `<div class="panel"><b>${esc(x.id)}</b><p>${esc(v?.tag_name||'لا يوجد إصدار مستقر')} · ${esc(x.license||'—')}</p><p dir="ltr">${f?esc(f.name)+' · '+(f.size/1048576).toFixed(1)+' MB':'اختيار يدوي'}</p>${button('detail','استعراض',x.id)}</div>`
 }catch{return '<p>تعذّر فحص '+esc(x.id)+'</p>'}
 }))
 if(id===seq)main.innerHTML='<h2>مقارنة الإصدارات</h2>'+xs.join('')
}
function settings(){
 main.innerHTML=`<h2>التخصيص</h2>${typeof ShelfUpdate==='undefined'?'':ShelfUpdate.controls()}${Sound.controls()}<div class="panel">${Object.entries({light:'المظهر الفاتح',still:'تقليل الحركة',hide:'إخفاء صور الناشرين',private:'عدم حفظ المشاهدات',manual:'إيقاف التمرير التلقائي'}).map(([key,label])=>`<div class="between file"><b>${(ICO[settingIcon[key]]||ICO.settings)()} ${label}</b>${button('toggle',pref[key]?'مفعّل':'متوقف',key)}</div>`).join('')}</div>
 <div class="panel"><h3>البيانات</h3><div class="strip">${button('clearRecent',ICO.trash()+' مسح المشاهدات')}${button('cache',ICO.refresh()+' تنظيف الذاكرة المؤقتة')}</div><p class="muted">يمكنك إزالة التطبيق من إعدادات أندرويد. الملفات المحفوظة في التنزيلات تبقى على جهازك.</p></div>
 <div class="panel">OpenShelf · Android 1.1.4 · 0BSD<p dir="ltr">${esc(cpu)}</p>الصور المميزة بعبارة ناشر تخص حساب GitHub. الترشيح تقريبي حسب المعمارية واسم الملف.</div>`
}
window.handleBack=(tone=true)=>{
 if(typeof ShelfUpdate!=='undefined'&&ShelfUpdate.back())return
 if(tone)Sound.play('back')
 if(stack.length<=1){location.href='openshelf://exit';return}
 stack.pop();go(...stack[stack.length-1],false)
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-a]')
 if(!el)return
 const a=el.dataset.a,v=el.dataset.v||''
 try{
 if(a in labels||['settings','detail'].includes(a))return go(a,v)
 if(a==='back')return window.handleBack(false)
 if(a==='retry'){cache.clear();return go(...stack[stack.length-1],false)}
 if(a==='more'&&more)more()
 if(a==='toggle'){pref[v]=!pref[v];theme();el.textContent=pref[v]?'مفعّل':'متوقف'}
 if(a==='cache'){cache.clear();exploreCache=null;try{localStorage.removeItem('exploreIndex')}catch{}say('تم تنظيف الكاش')}
 if(a==='clearRecent'){pref.recent=[];say('تم مسح المشاهدات')}
 if(a==='clear'){picked.clear();go(...stack[stack.length-1],false)}
 if(a==='pick'){
 if(picked.has(v))picked.delete(v)
 else if(picked.size<3)picked.set(v,catalog.get(v))
 else return say('اختر ثلاثة مشاريع كحد أقصى')
 el.innerHTML=picked.has(v)?ICO.check()+' محدد':ICO.plus()+' مقارنة';selection()
 }
 if(a==='compare')return picked.size>=2?go('compare'):say('اختر مشروعين على الأقل')
 if(a==='fav'){
 if(pref.fav[v])delete pref.fav[v];else pref.fav[v]=catalog.get(v)
 el.innerHTML=ICO.heart(!!pref.fav[v]);el.classList.toggle('on',!!pref.fav[v]);if(page==='wish')go('wish','',false)
 }
 if(a==='watch'){
 if(pref.watch[v])delete pref.watch[v];else pref.watch[v]={...current,tag:versions.find(x=>!x.prerelease)?.tag_name}
 el.textContent=pref.watch[v]?'إلغاء المتابعة':'متابعة الإصدار'
 }
 if(a==='updates'){
 const dest=$('#checks');dest.innerHTML=''
 for(const x of Object.values(pref.watch)){
 try{const latest=(await releases(x.id)).find(v=>!v.prerelease)?.tag_name
 dest.insertAdjacentHTML('beforeend',`<p>${esc(x.id)} · ${esc(latest||'—')} ${latest&&latest!==x.tag?'· إصدار مختلف عن بداية المتابعة':''}</p>`)
 }catch{dest.textContent+=' تعذّر فحص '+x.id}
 }
 }
 if(a==='read')await readme()
 if(a==='older'){
 const id=seq,newer=await releases(current.id,releasePage+1)
 if(id!==seq)return
 const old=versions.length;versions.push(...newer);releasePage++;renderRelease(newer.length?old:0)
 }
 if(a==='star'){
 $('#stars').dataset.value=v
 Array.from($('#stars').children).forEach((b,i)=>{b.innerHTML=ICO.star(i<Number(v));b.classList.toggle('on',i<Number(v))})
 }
 if(a==='review'){
 const score=Number($('#stars').dataset.value||pref.reviews[current.id]?.score)
 if(!score)return say('اختر تقييمًا')
 pref.reviews[current.id]={score,note:$('textarea').value};say('تم حفظ تقييمك')
 }
 if(a==='erase'){if(await askConfirm({title:'مسح سجل التنزيلات؟',body:'<p>هيتمسح سجل الطلبات بس، والملفات المنزّلة هتفضل في تنزيلات أندرويد.</p>',confirmLabel:'مسح السجل',danger:true})){pref.downloads=[];go('jobs','',false)}}
 if(a==='forget'){pref.downloads.splice(Number(v),1);go('jobs','',false)}
 if(a==='downloads')location.href='openshelf://downloads'
 if(a==='github'&&valid(v))location.href='https://github.com/'+v
 if(a==='source'||a==='get'){
 const r=current.id,f=assetList[Number(v)]
 const u=a==='source'?'https://github.com/'+r+'/archive/'+encodeURIComponent(v)+'.zip':f.browser_download_url
 if(a==='get'&&!validFile(u,r))return say('تم رفض رابط خارج مسار إصدار المشروع')
 const name=a==='source'?v+'.zip':f.name
 const conflict=abi(name)&&abi(name)!==abi(cpu)
 const kind=fileKind(name)
 const body=`<div class="confirmApp">${icon(r)}<div><b dir="ltr">${esc(r.split('/')[1])}</b><small>الناشر: <bdi dir="ltr">${esc(r.split('/')[0])}</bdi> · الإصدار: <bdi dir="ltr">${esc(versions[Number($('#version')?.value||0)]?.tag_name||current.branch||'')}</bdi></small></div></div>
 <p class="confirmFile" dir="ltr">${esc(name)}</p>
 <p class="fileMeta"><span>النوع: ${esc(kind.badge)}</span><span>الحجم: <bdi>${f?(f.size/1048576).toFixed(1)+' MB':'غير معروف'}</bdi></span><span>بصمة SHA256: ${f?.digest?'متوفرة من الناشر':'غير متوفرة من الناشر'}</span></p>
 ${conflict?'<p class="confirmWarn">تنبيه: معمارية الملف مختلفة عن معمارية جهازك.</p>':''}
 <p class="confirmWarn">هيتبعت الملف لتنزيلات أندرويد، ومفيش تثبيت تلقائي. وافق بس لو تثق في الناشر؛ وجود المشروع في الفهرس وبصمة SHA256 لوحدها مش ضمان أمان.</p>`
 if(!await askConfirm({title:a==='source'?'تنزيل الكود المصدري؟':'تنزيل الملف؟',body,confirmLabel:'تنزيل الآن',danger:!!conflict}))return
 pref.downloads.unshift({r,name,date:new Date().toLocaleDateString('ar-EG')})
 pref.downloads=pref.downloads.slice(0,100);save()
 location.href='openshelf://get/'+u
 say('راجع الطلب في تنزيلات النظام')
 }
 save()
 }catch(err){say(err.message);Sound.play('error')}
})
$('form').onsubmit=e=>{
 e.preventDefault()
 const q=$('form input').value.trim().replace(/^https?:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/,'')
 $('form input').blur();go(valid(q)?'detail':'search',q)
}
document.addEventListener('change',e=>{
 if(e.target.id==='version')renderRelease(Number(e.target.value))
 if(e.target.id==='order'){order=e.target.value;go('search',query,false)}
})
let scrollIdle
window.addEventListener('scroll',()=>{document.documentElement.classList.add('scrolling');clearTimeout(scrollIdle);scrollIdle=setTimeout(()=>document.documentElement.classList.remove('scrolling'),160);if(more&&!pref.manual&&scrollY+innerHeight>document.body.scrollHeight-600)more()},{passive:true})
theme()
if(typeof ShelfUpdate==='undefined')go('home')
else ShelfUpdate.init({platform:'android',version:'1.1.4',state:JSON.parse(localStorage.getItem('selfUpdate')||'{}'),
 write:x=>localStorage.setItem('selfUpdate',JSON.stringify(x)),enter:()=>go('home')})


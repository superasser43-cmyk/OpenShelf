'use strict'
const $=s=>document.querySelector(s),main=$('main')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const opts=JSON.parse(localStorage.getItem('shelf1')||'{}')
const pref={fav:{},watch:{},downloads:[],reviews:{},recent:[],...opts}
function save(){localStorage.setItem('shelf1',JSON.stringify(pref))}
const labels={home:'الرئيسية',search:'استكشف',library:'مكتبتي',jobs:'التنزيلات',wish:'المفضلة'}
const navPaths=['M3 10 12 3 21 10V21H15V14H9V21H3Z','M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 8l-3 5-5 3 3-5Z','M3 5h5v15H3zM11 5v15m4-14 6 14','M12 3v12m-6-6 6 6 6-6M3 16v5h18v-5','M12 21 3 12C-2 4 8 0 12 7C16 0 26 4 21 12Z']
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
async function api(path){
 const old=cache.get(path)
 if(old&&Date.now()<old.until)return old.data
 const controller=new AbortController(),end=setTimeout(()=>controller.abort(),18000)
 try{
 const res=await fetch('https://api.github.com/'+path,{credentials:'omit',signal:controller.signal})
 if(!res.ok)throw Error([403,429].includes(res.status)?'تجاوزت حد طلبات GitHub أو تعذّر الوصول. جرّب لاحقًا.':'خطأ GitHub '+res.status)
 const data=await res.json()
 if(cache.size>=32)cache.delete(cache.keys().next().value)
 cache.set(path,{until:Date.now()+300000,data});return data
 }finally{clearTimeout(end)}
}
const icon=r=>`<div class="icon">‹/›${pref.hide?'':`<img loading="lazy" class="avatar" alt="صورة الناشر" src="https://avatars.githubusercontent.com/${esc(r.split('/')[0])}?size=100">`}</div>`
document.addEventListener('load',e=>{if(e.target.className==='avatar')e.target.parentElement.classList.add('publisher')},true)
document.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.remove()},true)
function item(m){return {id:m.full_name,desc:m.description,stars:m.stargazers_count,license:m.license?.spdx_id,archived:m.archived,branch:m.default_branch,pushed:m.pushed_at}}
function card(x){
 catalog.set(x.id,x)
 const [owner,name]=x.id.split('/')
 return `<article class="app card" data-a="detail" data-v="${esc(x.id)}"><div class="row">${icon(x.id)}<div class="identity"><b dir="ltr">${esc(name)}</b><small dir="ltr">${esc(owner)}</small></div>${button('fav',pref.fav[x.id]?'♥':'♡',x.id,'heart')}</div>
 <p dir="auto">${esc(x.desc||x.id)}</p><footer><small class="mint">${x.stars!=null?'★ '+x.stars.toLocaleString('en'):'GitHub'} ${esc(x.license)}</small>${button('pick',picked.has(x.id)?'✓ محدد':'+ مقارنة',x.id)}</footer></article>`
}
const grid=xs=>'<div class="grid">'+xs.map(card).join('')+'</div>'
const chips=()=>'<div class="strip">'+Object.entries(topics).map(([k,v])=>button('search',k,'topic:'+v)).join('')+'</div>'
function feed(q,id){
 let n=1,busy=false
 more=async()=>{
 if(busy||id!==seq)return
 busy=true
 const tail=$('#more')
 tail.innerHTML=n===1?loading:'جارٍ جلب المزيد…'
 try{
 const p=new URLSearchParams({q:(q||'topic:android-app')+' android archived:false fork:false',sort:order,page:n,per_page:48})
 const xs=(await api('search/repositories?'+p)).items.map(item)
 if(id!==seq)return
 $('#results').insertAdjacentHTML('beforeend',xs.map(card).join(''))
 tail.innerHTML=xs.length===48&&n<20?button('more','المزيد'):'نهاية النتائج'
 if(xs.length<48||n>=20)more=null
 n++
 }catch(e){if(id===seq)tail.innerHTML=esc(e.message)+' '+button('more','إعادة المحاولة')}
 busy=false
 }
 more()
}
function bars(){
 $('nav').innerHTML=Object.entries(labels).map(([k,v],i)=>button(k,`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${navPaths[i]}"/></svg>${v}`,'',k===page?'on':'')).join('')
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
 main.innerHTML=`<div class="between"><h2>${esc(v||'استكشف')}</h2><select id="order"><option value="stars">الأكثر نجومًا</option><option value="updated">آخر تحديث</option></select></div>${chips()}${tray}<div class="grid" id="results"></div><div class="panel" id="more"></div>`
 $('#order').value=order;feed(q,id)
 }
 if(a==='detail'){main.innerHTML=loading;await details(v,id)}
 if(a==='wish')main.innerHTML='<h2>المفضلة</h2>'+tray+(Object.keys(pref.fav).length?grid(Object.values(pref.fav)):'اضغط على القلب لحفظ تطبيق.')
 if(a==='jobs')main.innerHTML=`<h2>طلبات التنزيل</h2><div class="between">${button('downloads','فتح تنزيلات النظام','','primary')}${button('erase','مسح السجل')}</div><p class="muted">تابع حالة التنزيل وافتح ملف APK من تنزيلات أندرويد. السجل يعرض الطلبات فقط.</p>${pref.downloads.map((d,i)=>`<div class="panel"><b dir="ltr">${esc(d.name)}</b><p>${esc(d.r)} · ${esc(d.date)}</p><div class="row">${button('detail','الإصدارات',d.r)}${button('forget','حذف السجل',i)}</div></div>`).join('')}`
 if(a==='library'){
 main.innerHTML=`<h2>مكتبتي</h2><p class="muted">مشاريع تتابعها يدويًا. لا نفحص التطبيقات المثبّتة على هاتفك.</p>${button('updates','فحص الإصدارات')}<div id="checks"></div>${tray}${grid(Object.values(pref.watch))}`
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
 main.innerHTML=`<div class="panel"><div class="row">${icon(current.id)}<div class="identity"><b dir="ltr">${esc(current.id.split('/')[1])}</b><small dir="ltr">${esc(current.id)}</small></div>${button('fav',pref.fav[current.id]?'♥':'♡',current.id,'heart')}</div><p dir="auto">${esc(current.desc)}</p><small>★ ${current.stars} · ${esc(current.license||'ترخيص غير محدد')} · ${esc(current.pushed?.slice(0,10))}</small>${current.archived?'<p class="bad">المشروع مؤرشف</p>':''}<div class="strip">${button('watch',pref.watch[current.id]?'إلغاء المتابعة':'متابعة الإصدار',current.id)}${button('github','GitHub ↗',current.id)}${button('pick',picked.has(current.id)?'✓ محدد':'مقارنة',current.id)}</div><div id="compare" class="row"></div></div>
 <div id="versions" class="panel"></div>
 <div class="panel" id="read">${button('read','عرض الوصف والصور')}</div>
 <div class="panel"><b>تقييمي الخاص</b><div class="strip" id="stars" dir="ltr">${[1,2,3,4,5].map(n=>button('star',n<=review.score?'★':'☆',n)).join('')}</div><textarea maxlength="800" placeholder="اكتب تعليقك">${esc(review.note)}</textarea>${button('review','حفظ التقييم')}</div>
 <h2>اكتشف أيضًا</h2>${grid(apps.filter(x=>x.id!==current.id).slice(0,3))}`
 renderRelease(Math.max(0,list.findIndex(x=>!x.prerelease)))
}
function renderRelease(i){
 const release=versions[i],r=current.id
 assetList=release?.assets||[]
 const target=best(assetList)
 const file=f=>{
 const apk=/\.apk$/i.test(f.name),n=assetList.indexOf(f)
 return `<div class="file ${f===target?'best':''}">${f===target?'<small class="mint">مرشّح حسب اسم الملف</small>':''}<b dir="ltr">${esc(f.name)}</b><small>${(f.size/1048576).toFixed(1)} MB · ↓ ${f.download_count} ${apk?'· '+esc(abi(f.name)||'عام أو غير محدد'):''}</small><br>${button('get',apk?'تنزيل APK':'تنزيل',n,f===target?'primary':'')}${f.digest?'<details><summary>بصمة الناشر على GitHub</summary><pre dir="ltr">'+esc(f.digest)+'</pre></details>':''}</div>`
 }
 const apks=assetList.filter(f=>/\.apk$/i.test(f.name)&&f!==target)
 $('#versions').innerHTML=`<b>الإصدارات</b><p class="muted">معمارية التشغيل · ${esc(abi(cpu)||cpu)}</p>
 ${release?`<select id="version">${versions.map((v,j)=>`<option value="${j}" ${i===j?'selected':''}>${esc(v.tag_name)} ${v.prerelease?'تجريبي':''}</option>`).join('')}</select>
 ${versions.length===releasePage*12?button('older','إصدارات أقدم'):''}
 <details><summary>سجل التغييرات</summary><pre dir="auto">${esc(release.body||'')}</pre></details>
 ${target?file(target):'<p class="bad">لا يوجد اختيار تلقائي مؤكد لهذا الإصدار.</p>'}${apks.map(file).join('')}
 <details><summary>الملفات الأخرى</summary>${assetList.filter(f=>!/\.apk$/i.test(f.name)).map(file).join('')}</details>`:'<p>لا توجد إصدارات منشورة.</p>'}
 ${button('source','الكود المصدري ZIP',release?.tag_name||current.branch)}
 <p class="muted">راجع المطوّر والإصدار قبل التثبيت. التطبيق يعرض البصمة المعلنة فقط. لا يثبّت حزمًا تلقائيًا.</p>`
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
 media+=`<img loading="lazy" alt="" src="${esc(u.href)}">`
 }catch{}
 }
 $('#read').innerHTML='<div class="strip gallery">'+media+'</div><pre dir="auto">'+esc(text)+'</pre>'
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
 main.innerHTML=`<h2>التخصيص</h2>${typeof ShelfUpdate==='undefined'?'':ShelfUpdate.controls()}${Sound.controls()}<div class="panel">${Object.entries({light:'المظهر الفاتح',still:'تقليل الحركة',hide:'إخفاء صور الناشرين',private:'عدم حفظ المشاهدات',manual:'إيقاف التمرير التلقائي'}).map(([key,label])=>`<div class="between file"><b>${label}</b>${button('toggle',pref[key]?'مفعّل':'متوقف',key)}</div>`).join('')}</div>
 <div class="panel"><h3>البيانات</h3><div class="strip">${button('clearRecent','مسح المشاهدات')}${button('cache','تنظيف الذاكرة المؤقتة')}</div><p class="muted">يمكنك إزالة التطبيق من إعدادات أندرويد. الملفات المحفوظة في التنزيلات تبقى على جهازك.</p></div>
 <div class="panel">OpenShelf · Android 1.1.1 · 0BSD<p dir="ltr">${esc(cpu)}</p>الصور المميزة بعبارة ناشر تخص حساب GitHub. الترشيح تقريبي حسب المعمارية واسم الملف.</div>`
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
 if(a==='cache'){cache.clear();say('تم تنظيف الكاش')}
 if(a==='clearRecent'){pref.recent=[];say('تم مسح المشاهدات')}
 if(a==='clear'){picked.clear();go(...stack[stack.length-1],false)}
 if(a==='pick'){
 if(picked.has(v))picked.delete(v)
 else if(picked.size<3)picked.set(v,catalog.get(v))
 else return say('اختر ثلاثة مشاريع كحد أقصى')
 el.textContent=picked.has(v)?'✓ محدد':'+ مقارنة';selection()
 }
 if(a==='compare')return picked.size>=2?go('compare'):say('اختر مشروعين على الأقل')
 if(a==='fav'){
 if(pref.fav[v])delete pref.fav[v];else pref.fav[v]=catalog.get(v)
 el.textContent=pref.fav[v]?'♥':'♡';if(page==='wish')go('wish','',false)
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
 Array.from($('#stars').children).forEach((b,i)=>b.textContent=i<Number(v)?'★':'☆')
 }
 if(a==='review'){
 const score=Number($('#stars').dataset.value||pref.reviews[current.id]?.score)
 if(!score)return say('اختر تقييمًا')
 pref.reviews[current.id]={score,note:$('textarea').value};say('تم حفظ تقييمك')
 }
 if(a==='erase'&&confirm('مسح السجل فقط؟')){pref.downloads=[];go('jobs','',false)}
 if(a==='forget'){pref.downloads.splice(Number(v),1);go('jobs','',false)}
 if(a==='downloads')location.href='openshelf://downloads'
 if(a==='github'&&valid(v))location.href='https://github.com/'+v
 if(a==='source'||a==='get'){
 const r=current.id,f=assetList[Number(v)]
 const u=a==='source'?'https://github.com/'+r+'/archive/'+encodeURIComponent(v)+'.zip':f.browser_download_url
 if(a==='get'&&!validFile(u,r))return say('تم رفض رابط خارج مسار إصدار المشروع')
 const name=a==='source'?v+'.zip':f.name
 const conflict=abi(name)&&abi(name)!==abi(cpu)
 if(!confirm(r+'\n'+name+(conflict?'\nتنبيه: معمارية الملف مختلفة.':'')+'\nإرسال الملف إلى تنزيلات أندرويد؟'))return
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
window.addEventListener('scroll',()=>{if(more&&!pref.manual&&scrollY+innerHeight>document.body.scrollHeight-600)more()})
theme()
if(typeof ShelfUpdate==='undefined')go('home')
else ShelfUpdate.init({platform:'android',version:'1.1.1',state:JSON.parse(localStorage.getItem('selfUpdate')||'{}'),
 write:x=>localStorage.setItem('selfUpdate',JSON.stringify(x)),enter:()=>go('home')})


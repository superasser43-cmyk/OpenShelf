const spinner='<div class="loading" role="status" aria-label="جارٍ التحميل"><i></i></div>'
const knownIcons={
 'laurent22/joplin':'Assets/LinuxIcons/256x256.png',
 'KDE/kdenlive':'data/icons/128-apps-kdenlive.png',
 'FreeCAD/FreeCAD':'src/Gui/Icons/freecad.svg',
 'audacity/audacity':'images/AudacityLogo.png',
 'obsproject/obs-studio':'UI/data/icons/obs.png',
 'Genymobile/scrcpy':'app/data/icon.png',
 'flameshot-org/flameshot':'data/img/app/flameshot.svg',
 'rustdesk/rustdesk':'res/icon.png',
 'localsend/localsend':'app/assets/img/logo-512.png',
 'VSCodium/vscodium':'icons/stable/codium.png'
}
function tile(r){
 const file=knownIcons[r]
 const image=file&&!P.hideImages?`<img loading="lazy" alt="صورة من مستودع ${esc(r)}" src="https://raw.githubusercontent.com/${esc(r)}/HEAD/${esc(file)}">`:''
 return `<div class="tile neutral" data-repo="${esc(r)}" title="رمز مستودع عام" role="img" aria-label="رمز مستودع عام"><svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7l-5 5 5 5m8-10 5 5-5 5M14 4l-4 16"/></svg>${image}</div>`
}
document.addEventListener('error',e=>{
 const parent=e.target?.parentElement
 if(parent?.classList.contains('shot'))parent.remove()
 if(parent?.classList.contains('tile')){
   e.target.remove()
   if(!e.target.onerror&&parent.dataset.repo&&!P.hideImages){iconQueue.push(parent);pumpIcons()}
 }
},true)
document.addEventListener('load',e=>{
 const img=e.target,box=img?.parentElement
 if(!box?.classList.contains('tile'))return
 if(img.naturalWidth>2*img.naturalHeight||img.naturalHeight>2*img.naturalWidth){img.remove();if(!img.onerror){iconQueue.push(box);pumpIcons()}return}
 box.title=img.alt
 box.setAttribute('aria-label',img.alt)
 box.classList.remove('neutral')
 img.classList.add('ready')
},true)
function architectureMismatch(name,arch){
 const groups={amd64:/amd64|x86[_-]64|x64/,arm64:/arm64|aarch64/,i386:/i[3-6]86|x86(?![_-]64)/,armhf:/armv7|armhf/,riscv64:/riscv64/}
 const found=Object.keys(groups).filter(key=>groups[key].test(name.toLowerCase()))
 return found.length===1&&found[0]!==arch?found[0]:''
}
function settings(){
 const toggle=(id,title,sub,on)=>`<div class="pref"><div><b>${title}</b><small>${sub}</small></div><button role="switch" aria-label="${title}" aria-checked="${!!on}" data-a="switch" data-v="${id}"><i></i></button></div>`
 const action=(id,label,sub,verb)=>`<div class="pref"><div><b>${label}</b><small>${sub}</small></div>${button(id,verb,'','plain')}</div>`
 out.innerHTML=`<div class="settings"><h1>الإعدادات</h1><div class="prefsGrid"><div>
 ${typeof ShelfUpdate==='undefined'?'':ShelfUpdate.controls()}<h2>الصوت</h2>${typeof Sound!=="undefined"?Sound.controls():""}<h2>المظهر</h2><div class="prefBox"><div class="themes">${['dark','light'].map(t=>`<button class="themeChoice ${t}" aria-pressed="${P.dark===(t==='dark')}" data-a="theme" data-v="${t}"><span><i></i><i></i><i></i></span>${t==='dark'?'داكن':'فاتح'}</button>`).join('')}</div>
 ${toggle('compact','عرض مدمج','مساحة أقل لكل تطبيق مع إخفاء الوصف',P.compact)}
 ${toggle('still','تقليل الحركة','إيقاف الحركات والانتقالات الزخرفية',P.still)}
 ${toggle('hideImages','إخفاء صور البطاقات','استخدام رمز المستودع فقط',P.hideImages)}</div>
 <h2>التصفّح والتنزيل</h2><div class="prefBox">
 <div class="pref"><div><b>مشاريع في كل دفعة</b><small>الدفعات الأكبر تعرض نتائج أكثر في كل طلب</small></div><select id="batch">${[24,48,72,96].map(n=>`<option ${(P.batch||72)===n?'selected':''}>${n}</option>`).join('')}</select></div>
 ${toggle('manual','تحميل يدوي','استخدم زر المزيد بدل التمرير التلقائي',P.manual)}
 ${toggle('noPrefetch','توفير البيانات','إيقاف جلب الدفعة التالية مسبقًا',P.noPrefetch)}
 ${toggle('noMedia','إخفاء معرض الصور','تقليل تحميل الصور في صفحة المشروع',P.noMedia)}
 ${toggle('noAvatar','إخفاء صور الناشرين','اعرض صور المستودعات فقط',P.noAvatar)}
 ${toggle('noRecent','تصفّح خاص محليًا','لا تضف مشاهدات جديدة لسجل الترشيحات',P.noRecent)}
 ${toggle('confirmDownloads','تأكيد كل تنزيل','اسألني قبل تنزيل ملفات الإصدارات',P.confirmDownloads)}
 </div>
 <h2>البيانات والتخزين</h2><div class="prefBox">
 ${action('clearHistory','سجل التنزيلات','اترك الملفات والعمليات النشطة كما هي','مسح')}
 ${action('clearCache','ذاكرة التخزين المؤقت','تحديث بيانات المشاريع عند زيارتها مجددًا','تنظيف')}

 ${action('folder','مجلد التنزيلات','عرض الملفات المحفوظة على جهازك','فتح ↗')}
 ${action('clearRecent','سجل المشاهدات','إزالة المشاريع من قسم شاهدتها مؤخرًا','مسح')}
 ${action('reset','التوصيات','تصفير اهتمامات التصنيفات مع الاحتفاظ بالمفضلة','إعادة ضبط')}</div></div>
 <div><h2>حول المتجر</h2><div class="prefBox about"><img src="/logo.png" width="72" alt=""><h2>OpenShelf</h2><small>1.5.1 · 0BSD</small><hr>
 <b dir="ltr">${esc(S.host.system)} · ${esc(S.host.arch)}</b><p>Podman · ${S.host.build?'متاح':'غير متاح'}</p><p>NVIDIA · ${S.host.gpu?'متاح':'لم يُكتشف'}</p></div>
 <h2>مصدر الصور</h2><div class="prefBox about">${tile('example/repository')}<p>رمز الكود يعني أن البطاقة بلا صورة معروضة. صورة المستودع قد تكون مستنتجة من اسم الملف. تظهر علامة «ناشر» على صورة الحساب. راجع اسم المالك والمستودع قبل التثبيت، فالصورة لا تثبت هوية الناشر.</p></div><h2>إزالة المتجر</h2><div class="prefBox danger">${action("purge","إزالة OpenShelf","إزالة الحزمة والبيانات المحلية مع الاحتفاظ بملفاتك","إزالة")}</div></div></div></div>`
}
const statusLabel=j=>({Checking:'فحص سلامة الملف',Paused:'متوقف مؤقتًا',Retrying:'إعادة المحاولة',Downloading:'تنزيل',Queued:'في الانتظار',Installing:'تثبيت',Building:'بناء',Done:'اكتمل',Failed:'تعذّر الإكمال'}[j.status]||j.status)
function progress(j){
 if(['Done','Failed'].includes(j.status))return ''
 const n=j.total?Math.min(100,Math.floor(j.bytes*100/j.total)):0
 return '<div class="meter"><progress max="100" '+(j.total?'value="'+n+'"':'')+'></progress> '+(j.total?n+'%':'')+'</div>'
}
function preferences(){
 document.body.classList.toggle('compact',!!P.compact)
 document.body.classList.toggle('still',!!P.still)
}
function recent(){
 return P.recent?.length?'<div class="bar"><h2>شاهدتها مؤخرًا</h2>'+button('clearRecent','مسح السجل')+'</div>'+grid(P.recent.slice(0,3)):''
}
document.addEventListener('keydown',e=>{
 if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();$('input').focus();$('input').select()}
 if(e.key==='Escape')$('aside').classList.remove('open')
 if(e.key==='Enter'&&e.target.matches('article.card'))e.target.click()
})
function filterAssets(e){
 if(!['findFile','fileType'].includes(e.target.id))return
 const q=$('#findFile').value.trim().toLowerCase(),type=$('#fileType').value
 let total=0
 document.querySelectorAll('#versions .file').forEach((row,i)=>{
 const x=rels[idx].files[i],name=x.name.toLowerCase()
 const match=name.includes(q)&&(type==='all'||(type==='match'?x.score>0:name.endsWith(type)))
 row.hidden=!match
 if(match)total++
 })
 $('#fileCount').textContent=String(total)
}
document.addEventListener('input',filterAssets)
document.addEventListener('change',filterAssets)

const iconQueue=[],iconMemo=new Map()
let iconBusy=0
function pumpIcons(){
 while(iconBusy<4&&iconQueue.length){
 const box=iconQueue.shift()
 if(!box.isConnected||box.querySelector('img')||P.hideImages)continue
 const r=box.dataset.repo,deep=!!box.closest('.appHero'),key=r+deep
 if(!r||r==='example/repository')continue
 iconBusy++
 if(iconMemo.size>250)iconMemo.delete(iconMemo.keys().next().value)
 if(!iconMemo.has(key))iconMemo.set(key,api('icon',{r,deep}).catch(()=>[]))
 iconMemo.get(key).then(links=>{
 if(!box.isConnected||box.querySelector('img')||P.hideImages)return
 if(deep&&links.length)iconMemo.set(r+false,Promise.resolve(links))
 const sources=[...links]
 if(!P.noAvatar)sources.push('https://avatars.githubusercontent.com/'+encodeURIComponent(r.split('/')[0])+'?size=96')
 function next(){
 if(!sources.length||!box.isConnected||P.hideImages)return
 const img=new Image(),src=sources.shift(),publisher=src.startsWith('https://avatars.')
 img.alt=publisher?'صورة حساب الناشر · '+r.split('/')[0]:'صورة من مستودع '+r
 img.onerror=next
 img.onload=()=>{
 if(!img.isConnected){next();return}
 box.classList.toggle('publisher',publisher)
 }
 box.append(img);img.src=src
 }
 next()
 }).finally(()=>{iconBusy--;pumpIcons()})
 }
}
if(typeof IntersectionObserver!=='undefined'){
 const watch=new IntersectionObserver(all=>{
 for(const e of all)if(e.isIntersecting){
 watch.unobserve(e.target);iconQueue.push(e.target)
 }
 pumpIcons()
 },{rootMargin:'260px'})
 new MutationObserver(changes=>{
 for(const change of changes){
 for(const n of change.removedNodes)if(n.nodeType===1)n.querySelectorAll('.tile').forEach(x=>watch.unobserve(x))
 for(const n of change.addedNodes)if(n.nodeType===1)n.querySelectorAll('.tile[data-repo]').forEach(x=>watch.observe(x))
 }
 }).observe(document.body,{childList:true,subtree:true})
 document.addEventListener('error',e=>{
 const b=e.target?.parentElement
 if(b?.dataset.repo&&!e.target.onerror)watch.observe(b)
 },true)
}
function formatted(md){
 return md.split('\n').slice(0,240).map(line=>{
 const text=esc(line.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/<[^>]+>/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').trim()).replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code>$1</code>')
 if(!text)return ''
 if(/^#+ /.test(text))return '<h3>'+text.replace(/^#+ /,'')+'</h3>'
 return '<p>'+text.replace(/^[-*] /,'• ')+'</p>'
 }).join('')
}
function gallery(md,r,branch){
 const links=[...md.matchAll(/!\[[^\]]*\]\(([^ )]+)|<img[^>]+src=["']([^"']+)|https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[\w-]+/gi)].map(x=>x[1]||x[2]||x[0])
 const media=P.noMedia?'':[...new Set(links)].filter(x=>!/badge|shields\.io|sponsor|logo|icon\.svg/i.test(x)).slice(0,16).map(x=>{
 try{
 const u=new URL(x,'https://raw.githubusercontent.com/'+r+'/'+branch+'/')
 if(u.hostname==='github.com'&&u.pathname.startsWith('/'+r+'/blob/')){u.hostname='raw.githubusercontent.com';u.pathname=u.pathname.replace('/blob/','/')}
 if(u.protocol!=='https:')return ''
 if(['youtube.com','www.youtube.com','youtu.be'].includes(u.hostname))return `<a class="videoBox" href="${esc(u.href)}"><b>▶</b>شاهد الفيديو على YouTube</a>`
 if(!['github.com','raw.githubusercontent.com','user-images.githubusercontent.com'].includes(u.hostname))return ''
 return `<button class="shot" data-a="zoom" data-v="${esc(u.href)}"><img loading="lazy" alt="لقطة من المشروع" src="${esc(u.href)}"></button>`
 }catch{return ''}
 }).join('')
 return (media?`<div class="bar"><h3>من صفحة المشروع</h3><div class="row">${button('slide','→','1')}${button('slide','←','-1')}</div><div class="gallery">${media}</div>`:'')+'<div class="readText" dir="auto">'+formatted(md)+'</div><details><summary>ملف README الأصلي</summary><pre dir="auto">'+esc(md)+'</pre></details>'
}
function filterList(){
 const input=$('#listSearch')
 if(!input||!document.querySelectorAll)return
 const text=(input.value||'').toLowerCase()
 const kind=$('#jobState')?.value
 for(const row of document.querySelectorAll('.task,.shelfRow')){
 const state=row.dataset.state
 row.hidden=!row.textContent.toLowerCase().includes(text)||!!(state&&kind&&kind!=='all'&&(kind==='active'?['Done','Failed'].includes(state):state!==kind))
 }
}
document.addEventListener('input',e=>{if(e.target.id==='listSearch')filterList()})
document.addEventListener('change',async e=>{
 if(e.target.id==='jobState')filterList()
 if(e.target.id==='batch'){P.batch=Number(e.target.value);await save();msg('تم حفظ حجم الدفعة')}
})
function rate(n){
 $('#score').value=n
 for(const b of document.querySelectorAll('.stars button'))b.classList.toggle('lit',Number(b.dataset.v)<=n)
}

async function readyApps(id){
 const holder=$('#readyApps')
 if(!holder||!document.createElement)return
 const ready=[]
 const ids=[0,10,7,13,8,11,15,5]
 for(let i=0;i<ids.length;i+=2){
 if(seq!==id)return
 await Promise.all(ids.slice(i,i+2).map(async index=>{
 const app=seed[index]
 try{
 const release=(await api('releases',{r:app.id,page:1})).find(x=>!x.beta)
 const f=release?.files.find(x=>x.score>0)
 if(f)ready.push({...app,cat:release.tag+' · '+(f.name.toLowerCase().endsWith('.deb')?'DEB':'AppImage')})
 }catch{}
 }))
 if(seq!==id)return
 if(ready.length>=3)break
 }
 if(ready.length)holder.innerHTML='<div class="bar"><h2>حزم مرشّحة لجهازك</h2><small>'+esc(S.host.arch)+' · مطابقة حسب اسم الملف</small></div>'+grid(ready.slice(0,3))
}
function updateTransfers(){
 const btn=$('#miniTransfer')
 if(!btn||!S)return
 const all=Object.values(S.jobs)
 const live=all.filter(j=>!['Done','Failed'].includes(j.status))
 const j=live.find(j=>j.status!=='Queued')||live[0]
 btn.hidden=!j||page==='jobs'
 if(j){
 const pct=j.total?Math.min(100,Math.floor(j.bytes/j.total*100)):0
 btn.textContent='↓ '+(j.total?pct+'%':statusLabel(j))+' · '+live.length
 btn.style?.setProperty('--pct',pct+'%')
 }
 const summary=$('#transferSummary')
 if(summary&&page==='jobs'){
 const counts=[live.length,all.filter(x=>x.status==='Done').length,all.filter(x=>x.status==='Failed').length]
 if(summary.dataset&&summary.dataset.count!==counts.join()){
 summary.dataset.count=counts.join()
 summary.innerHTML=counts.map((n,i)=>'<div>'+emblem([5,8,4][i])+'<b>'+n+'</b><small>'+['في الطابور والنقل','مكتملة','متعثرة أو ملغاة'][i]+'</small></div>').join('')
 }
 }
}
document.addEventListener('click',event=>{
 if(!document.querySelectorAll)return
 for(const menu of document.querySelectorAll('.filterMenu[open]'))if(!menu.contains(event.target))menu.open=false
},true)
document.addEventListener('keydown',event=>{
 if(event.key==='Escape')for(const menu of document.querySelectorAll('.filterMenu[open]'))menu.open=false
})
function speedPlot(row,j){
 const line=row.querySelector('.speedLine')
 if(!line||j.status!=='Downloading'||!Number.isFinite(j.speed))return
 const values=row.samples||(row.samples=[])
 values.push(Math.max(0,j.speed))
 if(values.length>28)values.shift()
 const peak=Math.max(1,...values)
 const points=values.map((n,i)=>[(28-values.length+i)*4,28-Math.round(25*n/peak)].join(',')).join(' ')
 line.setAttribute('points',points)
}

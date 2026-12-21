const $=q=>document.querySelector(q), out=$('section'),token=location.hash.slice(1)||sessionStorage.keyShelf
sessionStorage.keyShelf=token;history.replaceState(null,'','/')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
let S,P,page='home',seq=0,stack=[],timer,more=null,current=[],item,rels=[],idx=0,rpage=1,query='',sort='stars',license='',min=0,compatible=0
const size=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'
const fmt=n=>new Intl.NumberFormat('en',{notation:'compact'}).format(n)
function msg(t){$('#toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',6000)}
async function api(op,data={}){
 const res=await fetch('/',{method:'POST',headers:{'X-Shelf':token},body:JSON.stringify({op,...data})})
 if(res.status===403)throw Error('افتح المتجر من مشغّل OpenShelf')
 const v=await res.json();if(!res.ok)throw Error(v.error);return v
}
const nav={home:'الرئيسية',explore:'استكشف',cats:'التصنيفات',library:'مكتبتي',updates:'التحديثات',jobs:'التنزيلات',wish:'المفضلة',settings:'الإعدادات'}
const parts=[
['M3 11 12 3 21 11V20Q21 22 19 22H5Q3 22 3 20Z','M1.5 11 10 3Q12 1 14 3L22.5 11M9 21V15Q9 14 10 14H14Q15 14 15 15V21M10 9h4'],
['M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12','M16.8 7.2 14 14 7.2 16.8 10 10ZM10 10l4 4M12 2v2M2 12h2m16 0h2M12 20v2'],
['M3 3H10V10H3ZM14 14H21V21H14Z','M17.5 2 22 6.5 17.5 11 13 6.5ZM10 17.5A3.5 3.5 0 1 1 3 17.5a3.5 3.5 0 1 1 7 0M16.5 17.5h2'],
['M2 9H22L20 21H4Z','M4 9V6H20V9M6 6V3H18V6M9 13h6M10 16h4'],
['M4 12a8 8 0 1 1 3 6L4 21Z','M3 6v6h6M3 12a9 9 0 1 1 3 7m6-12v6l4 2'],
['M3 14V19Q3 22 6 22H18Q21 22 21 19V14L16 17H8Z','M12 2V14M7 9l5 5 5-5M6 4H4v2M18 4h2v2M16 19h1'],
['M12 21 3 12C-2 4 7 0 12 6 17 0 26 4 21 12Z','M6 9q0-2 2-2M17 11l-1 3-3 1 3 1 1 3 1-3 3-1-3-1Z'],
['M10 2h4l1 3 3 1 3-.5 2 4-2.5 2.5v2L22 17l-3 3-3-1-2 3h-4l-1-3-4 1-3-3 2-3v-3L1 9l2-4 4 1 2-1Z','M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 10a2 2 0 0 1 2 2'],
['M4 4h16v17H4Z','M9 2h6v5H9ZM8 13l3 3 5-6'],
['M2 20 4 14 16 2 22 8 10 20 2 22Z','M5 13l6 6M13 5l6 6M8 16l8-8'],
['M2 4h20v16H2Z','M2 8h20M5 6h1M8 6h1M9 11l-3 3 3 3M15 11l3 3-3 3'],
['M3 14V10a9 9 0 0 1 18 0v4H17V10H7v4Z','M3 13h4v7H5q-2 0-2-2ZM21 13h-4v7h2q2 0 2-2ZM10 12v5m4-6v8'],
['M2 4H22V20H2Z','M6 4v16M18 4v16M2 9h4m12 0h4M2 15h4m12 0h4M10 9l5 3-5 3Z'],
['M7 6h10q4 0 5 11 0 5-6-1H8q-6 6-6 1Q3 6 7 6Z','M5 11h5m-2.5-2.5v5M15 12h.5M18 10h.5M12 6V3h3'],
['M2 3h20v15H2Z','M5 12h3l2-5 3 8 2-5h4M12 18v3M8 21h8'],
['M5 5h14v14H5Z','M8 2v3m4-3v3m4-3v3M8 19v3m4-3v3m4-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M12 7l1.5 3.5L17 12l-3.5 1.5L12 17l-1.5-3.5L7 12l3.5-1.5Z'],
['M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0','M12 2q-9 10 0 20 9-10 0-20M3 8h18M3 16h18'],
['M1 9 12 3 23 9 12 15Z','M5 12v5q7 6 14 0v-5M22 10v8'],
['M2 5h7l3 3h10v12H2Z','M2 11h20M6 15h5'],
['M3 6a9 4 0 1 0 18 0 9 4 0 1 0-18 0V18a9 4 0 0 0 18 0V6','M3 12a9 4 0 0 0 18 0M17 12h.2M17 18h.2'],
['M6 2h12q2 0 2 2v16q0 2-2 2H6q-2 0-2-2V4q0-2 2-2Z','M10 5h4M10 19h4M8 10l3 3 5-5']]
function emblem(i){
 const [base,detail]=parts[i]
 return `<svg class="emblem" aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.55" style="--h:${[165,258,24,210,180,200,338,265][i%8]}"><path d="${base}" stroke="currentColor" fill="currentColor" fill-opacity=".16"/><path class="detail" d="${detail}" stroke="currentColor"/></svg>`
}
function artwork(type){
 const art={
 stream:'<g transform="rotate(-10 115 70)"><rect x="23" y="21" width="168" height="104" rx="19" fill="#312073" stroke="#c0aaff" stroke-width="4"/><rect x="34" y="32" width="146" height="80" rx="12" fill="#7462dd"/><circle cx="106" cy="71" r="28" fill="#d6c8ff"/><path d="M99 56 121 71 99 86Z" fill="#452d9b"/><path d="M78 137h53M105 127v8" stroke="#e3dbff" stroke-width="6" stroke-linecap="round"/><rect x="138" y="9" width="66" height="25" rx="12" fill="#ff6285"/><circle class="record" cx="151" cy="21" r="5" fill="white"/><path d="M164 18h26m-26 6h17" stroke="white" stroke-width="3"/></g>',
 audio:'<g transform="rotate(10 115 70)"><path d="M52 93V70a56 56 0 0 1 112 0v23" stroke="#ecfff6" stroke-width="14" fill="none"/><path d="M59 73a49 49 0 0 1 98 0" stroke="#33b9b8" stroke-width="5" fill="none"/><rect x="34" y="70" width="40" height="60" rx="17" fill="#083d57" stroke="#67ffde" stroke-width="6"/><rect x="142" y="70" width="40" height="60" rx="17" fill="#083d57" stroke="#67ffde" stroke-width="6"/>'+[12,30,52,35,20].map((n,i)=>'<rect class="soundbar" x="'+(86+i*10)+'" y="'+(87-n/2)+'" width="6" height="'+n+'" rx="3" fill="#fff58d" style="animation-delay:-'+i*.14+'s"/>').join('')+'</g>',
 notes:'<g transform="rotate(11 112 74)"><rect x="41" y="19" width="120" height="118" rx="16" fill="#ffc661" transform="rotate(-23 101 78)"/><rect x="55" y="15" width="124" height="118" rx="16" fill="#fff1df"/><path d="M84 10v17M148 10v17" stroke="#742345" stroke-width="9" stroke-linecap="round"/><path d="M79 55h75M79 76h60M79 97h32" stroke="#df8283" stroke-width="8" stroke-linecap="round"/><circle cx="160" cy="102" r="30" fill="#43337e"/><path d="M146 101l10 10 19-21" fill="none" stroke="#75ffe1" stroke-width="7" stroke-linecap="round"/></g>'
 }
 return '<svg class="poster" viewBox="0 0 220 150" aria-hidden="true">'+art[type]+'<path fill="#ffefac" d="M20 18l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z"/></svg>'
}
const cats={'إنتاجية':'productivity','تصميم':'graphics','تطوير':'developer-tools','صوتيات':'music','مونتاج':'video-editor','ألعاب':'gaming','أدوات النظام':'system-monitor','ذكاء اصطناعي':'artificial-intelligence','متصفحات':'browser','تعليم':'education','ملفات':'file-manager','قواعد البيانات':'database','موبايل':'android-tools'}
const seed=[
['laurent22/joplin','إنتاجية','دوّن ملاحظاتك ونظّم دفاتر العمل.'],
['KDE/kdenlive','مونتاج','حرّر مقاطع الفيديو على مسارات متعددة.'],
['sharkdp/bat','تطوير','اقرأ ملفات الكود بألوان واضحة من الطرفية.'],
['FreeCAD/FreeCAD','تصميم','صمّم نماذج هندسية ثلاثية الأبعاد.'],
['audacity/audacity','صوتيات','سجّل الصوت وعدّل المسارات والمؤثرات.'],
['fastfetch-cli/fastfetch','أدوات النظام','اعرض مواصفات جهازك ونظامك من الطرفية.'],
['ollama/ollama','ذكاء اصطناعي','شغّل نماذج اللغة محليًا على جهازك.'],
['FreeTubeApp/FreeTube','متصفحات','شاهد الفيديوهات من تطبيق مستقل لسطح المكتب.'],
['Heroic-Games-Launcher/HeroicGamesLauncher','ألعاب','نظّم ألعابك وشغّلها من مكتبة واحدة.'],
['rustdesk/rustdesk','إنتاجية','اتصل بأجهزة سطح المكتب عن بُعد.'],
['localsend/localsend','ملفات','شارك الملفات عبر الشبكة المحلية.'],
['flameshot-org/flameshot','تصميم','التقط صور الشاشة واكتب عليها.'],
['ventoy/Ventoy','أدوات النظام','جهّز وحدات إقلاع متعددة الأنظمة.'],
['VSCodium/vscodium','تطوير','محرر أكواد مفتوح المصدر لسطح المكتب.'],
['obsproject/obs-studio','مونتاج','سجّل الشاشة وأنشئ بثًا مباشرًا.'],
['AppFlowy-IO/AppFlowy','إنتاجية','رتّب الملاحظات والمهام في مساحة عمل واحدة.'],
['sqlitebrowser/sqlitebrowser','قواعد البيانات','تصفّح جداول SQLite وعدّلها.'],
['Genymobile/scrcpy','موبايل','اعرض شاشة هاتفك على أوبونتو.'],
['ankitects/anki','تعليم','راجع دروسك ببطاقات التكرار المتباعد.']
].map(([id,cat,desc])=>({id,cat,desc}))
const button=(a,t,v='',c='')=>`<button data-a="${a}" data-v="${esc(v)}" class="${c}">${t}</button>`
const catalog=new Map()
const compareSet=new Map()
const placeholders=()=>'<div class="skeletonGrid" role="status" aria-label="جارٍ تجهيز النتائج">'+Array.from({length:6},()=>'<div><b></b><i></i><i></i><i></i></div>').join('')+'</div>'
function card(x){
 catalog.set(x.id,x)
 const [owner,name]=x.id.split('/')
 const stars=x.downloads!=null?'↓ '+fmt(x.downloads):x.stars==null?x.cat||'GitHub':'★ '+fmt(x.stars)
 const chosen=compareSet.has(x.id)
 const licence=x.license&&x.license!=='NOASSERTION'?x.license:''
 return `<article tabindex="0" class="card project" data-a="detail" data-v="${esc(x.id)}">
 <button class="quick ${P.wish[x.id]?'saved':''}" aria-label="المفضلة" data-a="quick" data-v="${esc(x.id)}">${P.wish[x.id]?'♥':'♡'}</button>
 <div class="row">${tile(x.id)}<div style="min-width:0"><h3 dir="ltr" title="${esc(name)}">${esc(name)}</h3><small dir="ltr">${esc(owner)}</small></div></div>
 <p dir="auto">${esc(x.desc||'GitHub repository')}</p>
 <footer><span dir="auto">${esc(stars)}</span>${licence?'<small dir="ltr">'+esc(licence)+'</small>':''}${P.reviews[x.id]?'<small>'+esc(P.reviews[x.id].score)+' ★</small>':''}${S.library[x.id]?'<small>مثبّت</small>':''}
 <button data-a="pick" data-v="${esc(x.id)}" aria-pressed="${chosen}">${chosen?'✓ محدد':'+ مقارنة'}</button></footer></article>`
}
function compareTray(){
 const tray=$('#compareTray')
 if(!tray)return
 tray.hidden=!compareSet.size
 tray.innerHTML=`<div class="row">${[...compareSet.keys()].map(r=>button('pick',esc(r.split('/')[1])+' ×',r)).join('')}</div><div class="row">${button('clearPicks','مسح')}${button('compare','مقارنة ('+compareSet.size+')','','primary')}</div>`
 for(const el of document.querySelectorAll?.('.project [data-a=pick]')||[]){
 const selected=compareSet.has(el.dataset.v)
 el.setAttribute('aria-pressed',String(selected));el.textContent=selected?'✓ محدد':'+ مقارنة'
 }
}
function releaseFacts(rows){
 const stable=rows.find(x=>!x.beta)
 if(!stable)return {status:'لا يوجد إصدار مستقر في النتائج'}
 const files=stable.files.filter(f=>f.score>0)
 const best=files[0]&&files[0].score!==files[1]?.score?files[0]:null
 return {tag:stable.tag,date:stable.date?.slice(0,10),best,status:best?'مرشّح حسب الاسم':files.length?'اختيار يدوي':'لا توجد حزمة مطابقة بالاسم'}
}
async function compareProjects(){
 if(compareSet.size<2)return msg('اختر مشروعين أو ثلاثة للمقارنة')
 const dlg=document.createElement('dialog')
 dlg.className='compareDialog'
 dlg.innerHTML=`<div class="bar"><h2>مقارنة المشاريع · ${esc(S.host.arch)}</h2>${button('dismiss','إغلاق')}</div><p class="dim">أول إصدار مستقر في أحدث 15 إصدارًا. التوافق تقديري حتى فحص الملف.</p><div class="compareGrid">${placeholders()}</div>`
 document.body.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal()
 const cards=await Promise.all([...compareSet.values()].map(async x=>{
 let facts={},m=x
 try{const [info,list]=await Promise.allSettled([api('info',{r:x.id}),api('releases',{r:x.id,page:1})])
 if(info.status==='fulfilled')m=info.value
 if(list.status==='fulfilled')facts=releaseFacts(list.value)
 }catch{}
 const fields=[['الإصدار',facts.tag],['تاريخ النشر',facts.date],['الرخصة',m.license],['النجوم',m.stars==null?'—':fmt(m.stars)],['الملف',facts.best?.name],['الحجم',facts.best?size(facts.best.size):null],['بصمة GitHub',facts.best?(facts.best.digest?'متوفرة':'غير متوفرة'):null]]
 return `<div class="panel">${tile(x.id)}<h3 dir="ltr">${esc(x.id)}</h3><strong>${esc(facts.status||'تعذّر جلب بيانات الإصدار')}</strong>${fields.map(([label,value])=>`<div><small>${label}</small><b dir="auto">${esc(value||'—')}</b></div>`).join('')}${button('compareOpen','مراجعة المشروع',x.id,'primary')}</div>`
 }))
 if(dlg.isConnected)dlg.querySelector('.compareGrid').innerHTML=cards.join('')
}
function filterMenu(id,label,options,current){
 return `<details class="filterMenu" id="${id}"><summary><small>${label}</small><b>${esc(options[current])}</b></summary><div>${Object.entries(options).map(([value,name])=>button('filter',esc(name),id+'|'+value,current==value?'chosen':'')).join('')}</div></details>`
}
const grid=xs=>`<div class="grid">${xs.map(card).join('')}</div>`
const chips=()=>`<div class="strip">${Object.keys(cats).map((c,i)=>button('cat',emblem(i+8)+c,c,'chip')).join('')}</div>`
async function save(){await api('save',{prefs:P})}
function navDraw(){
 $('header [data-a=back]').hidden=page==='home'||stack.length<2
 if(!$('nav').innerHTML)$('nav').innerHTML=Object.keys(nav).map((a,i)=>([3,7].includes(i)?'<hr>':'')+button(a,emblem(i)+nav[a],'',a==page?'on':'')).join('')
 for(const b of $('nav').querySelectorAll?.('button')||[])b.classList.toggle('on',b.dataset.a===page)
 $('#device').textContent=S.host.system+' · '+S.host.arch
 document.body.classList.toggle('dark',!!P.dark)
}
function feature(i,title,label,art){
 const app=seed[i]
 return `<article tabindex="0" class="card spotlight ${art}" data-a="detail" data-v="${app.id}"><div class="drawing" aria-hidden="true">${artwork(art)}</div><div class="caption"><small>${label}</small><h2>${title}</h2><div class="row">${tile(app.id)}<strong dir="ltr">${esc(app.id.split('/')[1])}</strong>${button('detail','اكتشف',app.id)}</div></div></article>`
}
function home(){
 const score=x=>(P.wish[x.id]?10:0)+(P.interests[x.cat]||0)
 const picks=seed.filter((_,i)=>![0,4,14].includes(i)).sort((a,b)=>score(b)-score(a))
 out.innerHTML=`<div class="bar welcome"><h1>مختارات اليوم</h1>${button('explore','استكشف GitHub','','plain')}</div>
 <div class="features">${feature(14,'استوديو البث الخاص بك','تسجيل الشاشة والبث','stream')}${feature(4,'صوتك بلمستك','تحرير الصوت','audio')}${feature(0,'أفكارك في مكان واحد','كتابة وتنظيم','notes')}</div>
 ${chips()}<div id="readyApps"></div><div class="bar"><h2>تطبيقات مقترحة لك</h2>${button('shuffle','تغيير الترشيحات','','plain')}</div><div id="picks">${grid(picks.slice(0,6))}</div>
 ${recent()}<h2>أدوات للمبدعين</h2>${grid([1,3,11].map(i=>seed[i]))}<h2>اكتشف المزيد من GitHub</h2><div id="live"></div>`
 feed('topic:linux topic:desktop-app','stars')
 if(!P.noPrefetch)readyApps(seq)
}
let rotation=0
function downloads(){
 if(!$('#downloadList')||!out.contains?.($('#downloadList'))){
 out.innerHTML='<div class="bar"><h2>التنزيلات</h2>'+button('folder','فتح مجلد التخزين')+button('clearHistory','مسح السجل','','plain')+'</div><div id="transferSummary"></div><div class="listBar"><input id="listSearch" type="search" placeholder="ابحث في التنزيلات"><select id="jobState"><option value="all">الكل</option><option value="active">جارية</option><option value="Done">مكتملة</option><option value="Failed">متعثرة أو ملغاة</option></select></div><div id="downloadList"></div>'
 }
 const list=$('#downloadList')
 updateTransfers()
 if(!Object.keys(S.jobs).length){if(!list.children?.length)list.innerHTML='<p id="emptyJobs">لا توجد تنزيلات بعد</p>';return}
 $('#emptyJobs')?.remove()
 for(const j of Object.values(S.jobs)){
 let row=$('#task'+j.id)
 if(!row){
 row=document.createElement('article')
 row.id='task'+j.id
 row.className='panel task'
 row.innerHTML=`<div class="row">${tile(j.r)}<div style="min-width:0;flex:1"><strong dir="ltr">${esc(j.r)} · ${esc(j.tag)}</strong><div class="dim" dir="ltr">${esc(j.name)}${architectureMismatch(j.name,S.host.arch)?'<small class="archWarn">معمارية مختلفة</small>':''}</div></div><div class="tools row"></div></div><div class="bar"><b class="state"></b><div class="row"><svg class="speedPlot" aria-label="تغير سرعة التنزيل" viewBox="0 0 110 30" width="110" height="30"><polyline class="speedLine" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="rate dim" dir="ltr"></span></div></div><div class="track"><i></i></div><div class="info"></div>`
 list.prepend(row)
 }
 const q=s=>row.querySelector(s)
 const done=['Failed','Done'].includes(j.status)
 const percent=j.total?Math.min(100,100*j.bytes/j.total):0
 speedPlot(row,j)
 const pct=j.status==='Done'?100:percent
 row.style?.setProperty('--pct',pct+'%')
 if(row.style)row.classList.toggle('running',j.status==='Downloading')
 q('.track i').style.width=pct+'%'
 q('.track').classList.toggle('indef',!done&&!j.total&&j.status!=='Paused')
 const speed=j.speed&&j.status==='Downloading'?size(j.speed)+'/s  ·  ':''
 const eta=speed&&j.total>j.bytes?'  ·  '+Math.ceil((j.total-j.bytes)/j.speed)+' s':''
 const rate=speed+size(j.bytes)+(j.total?' / '+size(j.total)+'  ·  '+Math.floor(pct)+'%':'')+eta
 if(q('.rate').textContent!==rate)q('.rate').textContent=rate
 if(row.dataset.state===j.status)continue
 row.dataset.state=j.status
 q('.state').textContent=j.cancel?'ملغى':statusLabel(j)
 q('.tools').innerHTML=(j.status==='Paused'?button('resume','استكمال',j.id):['Downloading','Retrying'].includes(j.status)?button('pause','إيقاف مؤقت',j.id):'')+(['Queued','Downloading','Retrying','Paused'].includes(j.status)?button('cancel','إلغاء',j.id,'plain'):'')
 if(done)q('.tools').innerHTML=(j.path?button('reveal','فتح الموقع',j.id):'')+(j.request&&j.status==='Failed'?button('retryJob','إعادة المحاولة',j.id):'')+button('forget','مسح من السجل',j.id,'plain')
 q('.info').innerHTML=j.error&&!j.cancel?'<pre class="warn">'+esc(j.error)+'</pre>':done&&j.path?'<details><summary>المسار والبصمة</summary><pre>'+esc(j.path)+'\n'+esc(j.proof||j.sha256)+'</pre></details>':''
 }
 filterList()
}


function feed(q,order){
 const count=page==='explore'&&(compatible||sort==='downloads')?24:(P.batch||72)
 const fetchPage=i=>api('search',{q,sort:order,page:i,count})
 let ahead=null
 let n=1,busy=false,id=seq,seen=new Set()
 const live=$('#live')
 live.innerHTML='<div class="grid" id="results"></div><div id="tail" class="panel"></div>'
 const tail=$('#tail')
 more=async()=>{
 if(busy||id!==seq)return
 busy=true;tail.innerHTML=seen.size?spinner:placeholders()
 try{
 let xs=(await ahead)||await fetchPage(n);ahead=null
 const ended=xs.length<count||n>=Math.floor(1000/count)
 if((sort==='downloads'||compatible)&&page==='explore'){
 const subset=xs.slice(0,compatible?24:8)
 for(let start=0;start<subset.length;start+=4){
 if(id!==seq)return
 await Promise.all(subset.slice(start,start+4).map(async x=>{
 try{const latest=(await api('releases',{r:x.id,page:1})).find(t=>!t.beta)
 if(latest)x.match=latest.files.some(a=>a.score)
 if(latest)x.downloads=latest.files.reduce((s,a)=>s+a.downloads,0)
 }catch{}
 }))
 }
 if(compatible)xs=xs.filter(x=>x.match)
 if(sort==='downloads')xs.sort((a,b)=>(b.downloads??-1)-(a.downloads??-1))
 }
 if(id!==seq)return
 n++
 const stop=ended
 xs=xs.filter(x=>!seen.has(x.id)&&(page==='home'||!min||Number(P.reviews[x.id]?.score||0)>=min))
 xs.forEach(x=>seen.add(x.id))
 if(page==='explore')$('#visibleCount').textContent=seen.size+' مشروع معروض'
 $('#results').insertAdjacentHTML('beforeend',xs.map(card).join(''))
 tail.innerHTML=stop?(seen.size?'نهاية النتائج':'لا توجد نتائج'):button('more','عرض المزيد')
 if(stop)more=null
 else if(!P.noPrefetch&&!P.manual&&count>24)ahead=fetchPage(n).catch(()=>null)
 }catch(e){if(id!==seq)return;tail.innerHTML='تعذّر الاتصال بـ GitHub · '+esc(e.message)+' '+button('more','إعادة المحاولة');busy=false}
 busy=false
 }
 more()
}
window.addEventListener('scroll',()=>{if(more&&!P.manual&&innerHeight+scrollY>document.body.scrollHeight-1050)more()})
function explore(q){
 query=q
 const category=Object.keys(cats).find(k=>'topic:'+cats[k]===q)
 const active=!!(compatible||license||min||sort!=='stars')
 out.innerHTML=`<div class="discover"><div class="bar"><div><small>GITHUB  /  ${esc(S.host.arch)}</small><h1>${esc(category||q||'استكشف التطبيقات')}</h1></div><div class="row">${button('layout',P.rows?'عرض شبكي':'عرض قائمة','','plain')}${button('clearFilters','إعادة الضبط','',active?'primary':'plain')}</div></div>
 <div class="strip categories">${Object.keys(cats).map((c,i)=>button('cat',emblem(i+8)+c,c,'chip '+(category===c?'selected':''))).join('')}</div>
 <div class="filterDock">${filterMenu('sort','الترتيب',{stars:'الأكثر نجومًا',updated:'آخر نشاط',new:'مشاريع جديدة',trend:'صاعدة هذا الشهر',downloads:'تنزيلات عينة'},sort)}
 ${filterMenu('license','الترخيص',{'':'كل التراخيص',mit:'MIT','apache-2.0':'Apache 2','gpl-3.0':'GPL 3'},license)}
 ${filterMenu('compat','التوافق',{0:'كل المستودعات',1:'مرشّحات أوبونتو'},compatible)}
 ${filterMenu('min','تقييمي',{0:'الكل',3:'٣ نجوم فأكثر',4:'٤ نجوم فأكثر',5:'٥ نجوم'},min)}</div>
 <div class="bar resultMeta"><strong id="visibleCount">النتائج</strong><small>${compatible?'فحص الإصدارات يستهلك طلبات إضافية':'اختر حتى ٣ مشاريع للمقارنة'}</small></div></div><div id="live"></div>`

 const date=new Date(Date.now()-30*86400000).toISOString().slice(0,10)
 let text=q||'topic:linux'
 const dict={'مونتاج':'video-editor','فيديو':'video','صوت':'audio','موسيقى':'music','ذكاء اصطناعي':'artificial-intelligence','متصفح':'browser','تعديل الصور':'image-editor','تحميل':'downloader','تصميم':'graphics','تسجيل الشاشة':'screen-recorder','ملفات':'file-manager','ملاحظات':'notes','ألعاب':'gaming'}
 for(const [k,v] of Object.entries(dict))if(text.includes(k)){text='topic:'+v;break}
 if(license)text+=' license:'+license
 if(sort==='new'||sort==='trend')text+=' created:>'+date
 feed(text,['updated','new'].includes(sort)?'updated':'stars')
}
async function detail(r,id){
 const [m,rs]=await Promise.all([api('info',{r}),api('releases',{r,page:1})])
 if(id!==seq)return
 document.body.classList.toggle("pending",false);scrollTo(0,0)
 if(!P.noRecent){P.recent=[m,...(P.recent||[]).filter(x=>x.id!==m.id)].slice(0,12);save()}item=m;rels=rs;rpage=1;idx=Math.max(0,rs.findIndex(x=>!x.beta))
 const cat=seed.find(x=>x.id===r)?.cat
 if(cat&&!P.noRecent){P.interests[cat]=(P.interests[cat]||0)+1;save()}
 const rev=P.reviews[r]||{}
 out.innerHTML=`<div class="panel appHero"><div class="bar"><div class="row">${tile(r)}<div><h1 dir="ltr">${esc(r.split('/')[1])}</h1><a class="dim"  href="https://github.com/${esc(r)}">${esc(r)} ↗</a></div></div>${button('fav',P.wish[r]?'♥ محفوظ':'♡ حفظ',r)}</div>
 <p dir="auto" style="margin:18px 0">${esc(m.desc)}</p><div class="row dim">★ ${fmt(m.stars)} · ${esc(m.license||'ترخيص غير محدد')} · ${esc(m.updated?.slice(0,10))} · ${S.host.arch}</div></div>
 ${m.archived||Date.now()-Date.parse(m.updated)>63072000000?'<div class="warn">المستودع مؤرشف أو لم يتلق تحديثًا منذ عامين.</div>':''}
 <div class="tabs">${button('tab','نظرة عامة','overview','chosen')}${button('tab','الإصدارات والملفات','versions')}${button('tab','تقييمي','rating')}</div>
 <div id="overview" class="tabPane"><div id="fastInstall"></div><div id="read" class="panel">${spinner}</div></div><div id="versions" class="panel tabPane" hidden></div>
 <div id="rating" class="panel tabPane" hidden><h3>تقييمي الخاص على الجهاز</h3><div class="stars" dir="ltr">${[1,2,3,4,5].map(n=>button('rate','★',n,n<=Number(rev.score||0)?'lit':'')).join('')}</div><input type="hidden" id="score" value="${Number(rev.score||0)}"><textarea maxlength="1200" placeholder="اكتب تعليقك">${esc(rev.note)}</textarea>${button('review','حفظ التقييم',r)}</div>
 <h2>مشاريع مشابهة</h2>${grid(seed.filter(x=>x.id!==r&&(x.cat===cat||m.topics.includes(cats[x.cat]))).slice(0,4))}${button('related','البحث عن المزيد',m.topics[0]||cats[cat]||'linux')}`
 versions()
 try{
 const md=await api('readme',{r})
 if(id!==seq)return
 $('#read').innerHTML=gallery(md,r,m.branch)
 }catch{if(id===seq)$('#read').textContent='README غير متاح'}
}
function versions(){
 const a=rels[idx],f=a?.files||[],best=f[0]?.score&&f[0].score!==f[1]?.score?f[0]:null
 const source=button('source','ZIP','zip')+button('source','TAR.GZ','tar')
 $('#fastInstall').innerHTML=`<div class="installBar"><div><strong>${esc(a?.tag||item.branch)} ${a?.beta?'· تجريبي':''}</strong><small dir="ltr">${best?esc(best.name)+' · '+size(best.size):'اختر الملف يدويًا'}</small></div>${best?button('install','تثبيت','0','primary'):button('tab','استعراض الملفات','versions')}</div>`
 $('#versions').innerHTML=`<div class="bar"><h3>الإصدارات</h3>${a?'<select id="version">'+rels.map((x,i)=>`<option value="${i}" ${idx===i?'selected':''}>${esc(x.tag)} ${x.beta?'تجريبي':''}</option>`).join('')+'</select>':'لا توجد إصدارات منشورة'} ${rels.length===rpage*15?button('older','إصدارات أقدم'):''}</div>
 ${a?`<p class="dim">${esc(a.date?.slice(0,10))} · ${fmt(f.reduce((n,x)=>n+x.downloads,0))} تنزيل لأصول هذا الإصدار</p>`:''}
 ${best?`<div class="panel"><b>الملف المرشّح</b><p dir="ltr">${esc(best.name)} · ${size(best.size)}</p>${button('install','تثبيت','0','primary')}</div>`:'<div class="warn">لا يوجد اختيار وحيد موثوق من أسماء الملفات. راجع المعمارية والإصدار يدويًا.</div>'}
 <small>تعمل AppImage بصلاحياتك. قد تنفّذ حزم DEB تعليمات بصلاحيات الجذر. راجع الناشر قبل الموافقة.</small>
 ${a?`<details><summary>سجل التغييرات</summary><pre dir="auto">${esc(a.notes)}</pre></details><h3>الملفات (<span id="fileCount">${f.length}</span>)</h3><div class="filterFiles"><input id="findFile" type="search" placeholder="بحث باسم الملف" aria-label="بحث باسم الملف"><select id="fileType" aria-label="نوع الحزمة"><option value="all">كل الملفات</option><option value="match">مطابق بالاسم</option><option value=".deb">DEB</option><option value=".appimage">AppImage</option></select></div>`:''}
 ${f.map((x,i)=>`<div class="file bar"><div style="max-width:100%"><b dir="ltr">${esc(x.name)}</b>${architectureMismatch(x.name,S.host.arch)?'<small class="archWarn">معمارية مختلفة</small>':''}<br><small>${size(x.size)} · ↓ ${fmt(x.downloads)} · ${x.digest?'SHA256':'بدون بصمة من GitHub'} ${x.score?'· مطابق بالاسم':''}</small></div><div class="row">${button('download','تنزيل',i,'plain')}${/\.(deb|appimage)$/i.test(x.name)?button('install','تثبيت',i):''}</div></div>`).join('')}
 <h2>الكود المصدري</h2><div class="row">${source}</div><details><summary>بناء من المصدر · تجريبي</summary><p>يتطلب Podman. يبني حزمة Python wheel أو مجلد dist لمشاريع npm ذات ملف قفل. الاتصال بالشبكة متاح داخل الحاوية.</p>${button('node','Node.js')} ${button('python','Python')}</details>`
}
async function library(id,updates){
 out.innerHTML='<h2>'+nav[page]+'</h2><input id="listSearch" placeholder="ابحث في المكتبة" type="search">'
 if(!Object.keys(S.library).length)out.innerHTML+='<div class="panel">ستظهر هنا التطبيقات المثبّتة بواسطة OpenShelf.</div>'
 for(const [r,x] of Object.entries(S.library)){
 let status=esc(x.tag)
 if(updates){
 try{const latest=(await api('releases',{r,page:1})).find(a=>!a.beta)
 status+=!latest?' · لا يوجد إصدار مستقر':latest.tag===x.tag?' · مطابق للإصدار المستقر':' ← '+esc(latest.tag)+' · راجع الإصدار'}
 catch{status+=' · تعذّر الفحص'}
 }
 if(seq!==id)return
 out.insertAdjacentHTML('beforeend',`<div class="panel bar shelfRow"><div><h3 dir="ltr">${esc(r)}</h3>${status}</div><div class="row">${button('detail','الإصدارات',r)} ${button('launch','تشغيل',r,'primary')} ${button('verify','تحقق من التطبيق',r)} ${button('remove','إزالة',r,'plain')}</div><div class="report"></div></div>`)
 }
}
async function go(a,v='',push=true){
 if(push){
 if(stack.length)stack[stack.length-1].y=window.scrollY||0
 stack.push([a,v])
 if(stack.length>50)stack.shift()
 }
 page=a;more=null;const id=++seq
 preferences();navDraw();updateTransfers();document.body.classList.toggle('listMode',!!P.rows)
 if(a!=='detail')scrollTo(0,0)
 document.body.classList.toggle('pending',a==='detail')
 try{
 if(a==='home'){ $('input').value='';home() }
 if(a==='cats')out.innerHTML='<h2>التصنيفات</h2><div class="grid">'+Object.keys(cats).map((c,i)=>button('cat',emblem(i+8)+c,c,'panel')).join('')+'</div>'
 if(a==='explore'){$('input').value=v.startsWith('topic:')?'':v;explore(v)}
 if(a==='detail')await detail(v,id)
 if(a==='wish')out.innerHTML='<h2>المفضلة</h2>'+(Object.keys(P.wish).length?grid(Object.values(P.wish)):'احفظ تطبيقًا من صفحته.')
 if(a==='jobs')downloads()
 if(a==='library'||a==='updates')await library(id,a==='updates')
 if(a==='settings')settings()
 }catch(e){if(id===seq){document.body.classList.toggle('pending',false);scrollTo(0,0)}if(id===seq)out.innerHTML='<div class="warn">'+esc(e.message)+' '+button('retry','إعادة المحاولة')+'</div>'}
}
let refreshId=0
async function refresh(){const n=++refreshId;const data=await api('state');if(n!==refreshId)return;S=data;if(page==='jobs')downloads();else updateTransfers()}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-a]')
 if(!el)return
 const a=el.dataset.a,v=el.dataset.v
 $('aside').classList.remove('open')
 try{
 if(a==='pick'){
 if(compareSet.has(v))compareSet.delete(v)
 else if(compareSet.size>=3)return msg('الحد الأقصى ٣ مشاريع')
 else if(catalog.has(v))compareSet.set(v,catalog.get(v))
 compareTray();return
 }
 if(a==='compare')return await compareProjects()
 if(a==='clearPicks'){compareSet.clear();compareTray();return}
 if(a==='dismiss'||a==='compareOpen'){el.closest('dialog').close();if(a==='compareOpen')go('detail',v);return}
 if(a==='layout'){P.rows=!P.rows;document.body.classList.toggle('listMode',P.rows);el.textContent=P.rows?'عرض شبكي':'عرض قائمة';await save();return}
 if(a==='filter'||a==='clearFilters'){
 if(a==='clearFilters'){sort='stars';compatible=0;license='';min=0}
 else{
 const [id,value]=v.split('|')
 if(id==='sort')sort=value
 if(id==='compat')compatible=Number(value)
 if(id==='license')license=value
 if(id==='min')min=Number(value)
 }
 return go('explore',query,false)
 }
 if(a===page&&a in nav&&!['explore','updates'].includes(a)){scrollTo(0,0);return}
 if(a==='shuffle'){
 rotation=(rotation+6)%seed.length
 $('#picks').innerHTML=grid([...seed.slice(rotation),...seed.slice(0,rotation)].slice(0,6))
 return
 }
 if(a in nav||a==='detail')return go(a,v)
 if(a==='clearHistory'||a==='forget'){
 if(!confirm('مسح '+(v?'هذا السجل':'سجلات العمليات المنتهية')+' فقط؟ ستبقى الملفات والتنزيلات الجارية.'))return
 await api('clearHistory',{id:v||null})
 if(page==='jobs')for(const row of document.querySelectorAll('.task'))if(['Done','Failed'].includes(row.dataset.state)&&(!v||row.id==='task'+v))row.remove()
 await refresh();msg('تم مسح السجل')
 }
 if(a==='clearCache'){await api(a);iconMemo.clear();msg('تم تنظيف البيانات المؤقتة')}
 if(a==='reveal')await api(a,{id:v})
 if(a==='retryJob'){el.disabled=true;await api('retry',{id:v});await refresh();el.disabled=false}
 if(a==='purge'){
 if(!confirm('إزالة OpenShelf وإعداداته وسجلاتك من هذا الحساب؟ سيتم نقل التنزيلات والملفات الخاصة إلى مجلد OpenShelf-files منفصل. برامج DEB الأخرى ستبقى مثبتة.'))return
 el.disabled=true;await api('purge')
 }
 if(a==='slide')$('.gallery').scrollBy({left:Number(v)*Math.max(270,$('.gallery').clientWidth*.75),behavior:P.still?'instant':'smooth'})
 if(a==='zoom'){
 const dialog=document.createElement('dialog')
 dialog.className='viewer';dialog.innerHTML='<img alt="معاينة" src="'+esc(v)+'"><button>إغلاق</button>'
 document.body.append(dialog);dialog.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.showModal()
 }
 if(a==='rate')rate(Number(v))
 if(a==='tab'){
 for(const t of document.querySelectorAll('.tabPane'))t.hidden=t.id!==v
 for(const t of document.querySelectorAll('.tabs button'))t.classList.toggle('chosen',t===el)
 }

 if(a==='clearRecent'){P.recent=[];await save();if(page==='home')go(page,'',false);else msg('تم مسح السجل')}
 if(a==='switch'&&['compact','still','hideImages','manual','noPrefetch','noAvatar','noRecent','confirmDownloads','noMedia'].includes(v)){
 P[v]=!P[v];preferences();el.setAttribute('aria-checked',String(P[v]));await save()
 }
 if(a==='theme'){
 P.dark=v==='dark';P.theme=v;navDraw()
 for(const b of document.querySelectorAll('.themeChoice'))b.setAttribute('aria-pressed',String(b===el))
 await save()
 }
 if(a==='menu')$('aside').classList.add('open')
 if(a==='back'){stack.pop();if(!stack.length)stack.push(['home','']);const prev=stack.at(-1);await go(...prev,false)
 if(prev.y&&typeof requestAnimationFrame!=='undefined')requestAnimationFrame(()=>scrollTo(0,prev.y))}
 if(a==='retry'||a==='more'&&!more)go(...stack.at(-1),false)
 else if(a==='more')more()
 if(a==='cat'||a==='related')go('explore','topic:'+(cats[v]||v))
 if(a==='reset'){P.interests={};await save();msg('تم مسح سجل الترشيحات')}
 if(a==='quick'){
 if(P.wish[v])delete P.wish[v];else P.wish[v]=catalog.get(v)
 await save()
 if(page==='wish')go('wish','',false)
 else {el.textContent=P.wish[v]?'♥':'♡';el.classList.toggle('saved',!!P.wish[v]);el.classList.add('pop');setTimeout(()=>el.classList.remove('pop'),340)}
 msg(P.wish[v]?'تمت الإضافة للمفضلة':'تم الحذف من المفضلة')
 }
 if(a==='fav'){if(P.wish[v])delete P.wish[v];else P.wish[v]=item;await save();el.textContent=P.wish[v]?'♥ محفوظ':'♡ حفظ'}
 if(a==='review'&&!Number($('#score').value))return msg('اختر عدد النجوم أولًا')
 if(a==='review'){P.reviews[v]={score:$('#score').value,note:$('textarea').value};await save();msg('تم حفظ تقييمك')}
 if(a==='older'){
 const id=seq;el.disabled=true
 const next=await api('releases',{r:item.id,page:rpage+1})
 if(seq!==id)return
 if(next.length)idx=rels.length
 rels.push(...next);rpage++;versions()
 }
 if(['source','install','download','python','node'].includes(a)){
 const release=rels[idx],file=['install','download'].includes(a)?release.files[Number(v)]:null
 if(a==='download'&&P.confirmDownloads&&!confirm('تنزيل '+file.name+'؟'))return
 const mismatch=file&&architectureMismatch(file.name,S.host.arch)
 if(mismatch&&!confirm('الملف مخصص حسب اسمه لمعمارية '+mismatch+' ومعمارية جهازك '+S.host.arch+'. هل تريد المتابعة؟'))return
 if(a==='install'&&!confirm('تثبيت من '+item.id+'؟\n'+file.name+(file.score?'':'\nتنبيه: لم يتم تأكيد توافق الاسم مع الجهاز.')+'\nوافق فقط إذا كنت تثق بالناشر.'))return
 el.disabled=true
 await api('job',{mode:a,r:item.id,name:file?.name,tag:release?.tag||item.branch,page:1+Math.floor(idx/15),zip:v==='zip'})
 await refresh();go('jobs')
 }
 if(['pause','resume','cancel'].includes(a)){
 el.disabled=true
 try{await api(a,{id:v});await refresh()}finally{el.disabled=false}
 }
 if(a==='verify'){
 const holder=el.closest('.panel').querySelector('.report')
 el.disabled=true;holder.textContent='جارٍ فحص الملفات…'
 try{
 const result=await api('verify',{r:v})
 holder.innerHTML='<strong>'+(result.ok?'✓ اجتاز الفحص':'يحتاج مراجعة')+'</strong><pre dir="auto">'+esc(result.info)+'</pre>'+(!result.ok&&!result.blocked?button('repair','إصلاح بنفس الإصدار',v,'primary'):'')
 }catch(err){holder.textContent=err.message}finally{el.disabled=false}
 }
 if(a==='repair'&&confirm('استعادة ملفات الإصدار المثبت من حزمته الأصلية؟')){
 await api('repair',{r:v});await refresh();go('jobs')
 }
 if(['launch','remove','folder'].includes(a)){await api(a,{r:v});if(a==='remove'){await refresh();go('library')}}
 }catch(err){msg(err.message);el.disabled=false}
})
$('form').onsubmit=e=>{
 e.preventDefault()
 const q=$('input').value.trim().replace(/^https?:\/\/github\.com\//i,'').replace(/\/$/,'').replace(/\.git$/,'')
 if(/^[\w.-]+\/[\w.-]+$/.test(q))go('detail',q)
 else go('explore',q)
}
document.addEventListener('change',e=>{
 if(e.target.id==='version'){idx=Number(e.target.value);versions()}
})
async function start(){
 await refresh()
 P={interests:{},reviews:{},wish:{},...S.prefs}
 delete P.icons
 if(typeof Sound!=="undefined"){Sound.restore(P.sound);window.soundChanged=x=>{P.sound=x;save().catch(()=>{})}}
 P.dark=P.theme!=='light'
 if(typeof ShelfUpdate==='undefined')go('home')
 else ShelfUpdate.init({platform:'ubuntu',version:'1.5.1',state:S.selfUpdate,write:value=>api('selfUpdate',{value}),enter:()=>go('home')})
 setInterval(()=>api('ping').catch(()=>{}),45000)
 setInterval(async()=>{if(page==='jobs'||Object.values(S.jobs).some(j=>!['Done','Failed'].includes(j.status)))try{await refresh()}catch{}},900)
}
start().catch(e=>out.textContent=e.message)

#!/usr/bin/python3
import tempfile, http.client
import concurrent.futures, hashlib, http.server, json, os, platform, re, secrets, shutil
import sqlite3, subprocess as sp, sys, threading, time, urllib.parse as url
import urllib.request as net
from pathlib import Path

BASE=Path(__file__).resolve().parent
HOME=Path.home()/'.local/share/openshelf'
HOME.mkdir(parents=True,exist_ok=True,mode=0o700)
GH=os.environ.pop('OPENSHELF_TOKEN','')
TOKEN=secrets.token_urlsafe(32)
ARCH=sp.check_output(['dpkg','--print-architecture'],text=True).strip()
OS=platform.freedesktop_os_release()
GPU=shutil.which('nvidia-smi') and sp.run(['nvidia-smi','-L'],capture_output=True,timeout=8).returncode==0
HOST=dict(arch=ARCH,system=OS['PRETTY_NAME'],gpu=bool(GPU),build=bool(shutil.which('podman')))
jobs={}
queue=concurrent.futures.ThreadPoolExecutor(1)
lock=threading.RLock()
def check(ok,msg):
    if not ok: raise ValueError(msg)
def db(key,value=None):
    with lock,sqlite3.connect(HOME/'data.db') as conn:
        conn.execute('create table if not exists data(k text primary key,v text)')
        if value is not None:
            conn.execute('insert or replace into data values(?,?)',(key,json.dumps(value)))
        row=conn.execute('select v from data where k=?',(key,)).fetchone()
        return json.loads(row[0]) if row else {}
def api(path,ttl=900):
    key='cache:'+path
    old=db(key)
    if old and old['until']>time.time(): return old['data']
    headers={'User-Agent':'OpenShelf/1.5'}
    if GH: reqauth='Bearer '+GH
    try:
        req=net.Request('https://api.github.com/'+path,headers=headers)
        if GH:req.add_unredirected_header('Authorization',reqauth)
        with net.urlopen(req,timeout=14) as res: data=json.loads(res.read(16000000))
    except net.HTTPError as e:
        raise ValueError('GitHub '+str(e.code)+(' · API limit or access denied' if e.code in (403,429) else '')) from e
    db(key,dict(until=time.time()+ttl,data=data))
    return data
def repo(r):
    check(re.fullmatch(r'[A-Za-z0-9_-][\w.-]*/[A-Za-z0-9_-][\w.-]*',r,re.ASCII),'Invalid owner/project')
    return 'repos/'+r
def summary(m):
    return dict(id=m['full_name'],desc=m['description'],stars=m['stargazers_count'],
        license=(m.get('license') or {}).get('spdx_id'),updated=m['pushed_at'],archived=m['archived'],topics=m.get('topics',[]))
def rank(name,arch=ARCH,version=OS.get('VERSION_ID','')):
    s=name.lower()
    if re.search(r'win32|windows|macos|darwin|android|[\u202a-\u202e\u2066-\u2069]',s):return 0
    if not s.endswith(('.deb','.appimage')): return 0
    groups={'amd64':'amd64|x86_64|x86-64|x64','arm64':'arm64|aarch64','i386':'i[3-6]86|x86(?![_-]64)','armhf':'armhf|armv7l?','riscv64':'riscv64','all':'all|noarch'}
    matches={a for a,p in groups.items() if re.search(r'(?<![a-z0-9])('+p+r')(?![a-z0-9])',s)}
    if matches!={arch} and not (matches=={'all'} and s.endswith('.deb')): return 0
    if re.search('cuda|rocm|nvidia|avx|musl|alpine|raspbian|debian|debug|dbgsym|nightly|experimental|devel|appimage.zsync|[-_]dev[_.-]',s): return 0
    targets=re.findall(r'ubuntu[-_ ]?(\d\d(?:\.\d\d)?)',s)
    targets+=[v for n,v in [('focal','20.04'),('jammy','22.04'),('noble','24.04'),('questing','25.10'),('resolute','26.04')] if n in s]
    if any(v not in (version,version.split('.')[0]) for v in targets):return 0
    return (4 if targets else 0)+(2 if s.endswith('.deb') else 1)
def releases(r,page):
    rows=api(repo(r)+'/releases?per_page=15&page='+str(page),300)
    result=[]
    for item in rows:
        if item['draft']:continue
        files=[dict(name=a['name'],size=a['size'],downloads=a['download_count'],digest=a.get('digest'),
            url=a['browser_download_url'],score=rank(a['name'])) for a in item['assets']]
        result.append(dict(tag=item['tag_name'],beta=item['prerelease'],date=item['published_at'],
            notes=(item['body'] or '')[:8000],files=sorted(files,key=lambda x:-x['score'])))
    return result
def checksum(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        while data:=f.read(1048576):h.update(data)
    return h.hexdigest()

def download(link,path,j,limit=8*1024**3,expected=None,digest=None):
    p=url.urlsplit(link)
    check(p.scheme=='https' and p.netloc in ('github.com','codeload.github.com'),'Invalid download host')
    check(not path.exists() and not path.is_symlink(),'Destination exists')
    tmp=path.parent/('.part-'+secrets.token_hex(8))
    failures=0
    etag=None
    try:
        while True:
            while j.get('pause') and not j.get('cancel'):
                j.update(status='Paused',speed=0)
                time.sleep(.15)
            check(not j.get('cancel'),'Cancelled')
            offset=tmp.stat().st_size if tmp.exists() else 0
            headers={}
            if offset and (etag or digest):
                headers['Range']=f'bytes={offset}-'
                if etag:headers['If-Range']=etag
            j.update(status='Downloading',speed=0)
            try:
                with net.urlopen(net.Request(link,headers=headers),timeout=24) as res:
                    check(res.url.startswith('https://'),'HTTPS required')
                    meta=getattr(res,'headers',{})
                    if getattr(res,'status',200)==206:
                        check('Range' in headers and meta.get('Content-Range','').startswith(f'bytes {offset}-'),'Invalid partial response')
                    else:offset=0
                    etag=meta.get('ETag')
                    length=int(meta.get('Content-Length',0))
                    total=expected or (offset+length if length else 0)
                    check(total<=limit,'File too large')
                    if total:check(shutil.disk_usage(path.parent).free>total-offset,'مساحة التخزين غير كافية')
                    j.update(total=total,bytes=offset)
                    start=time.monotonic()
                    with tmp.open('ab' if offset else 'wb') as out:
                        while not j.get('pause'):
                            check(not j.get('cancel'),'Cancelled')
                            block=res.read(131072)
                            if not block:break
                            check(out.tell()+len(block)<=limit,'File too large')
                            out.write(block)
                            j.update(bytes=out.tell(),speed=int((out.tell()-offset)/max(.1,time.monotonic()-start)))
                    if j.get('pause') and (not total or tmp.stat().st_size<total):continue
                check(not j.get('cancel'),'Cancelled')
                if total and tmp.stat().st_size!=total:raise ConnectionError('Incomplete file')
                j.update(status='Checking',speed=0)
                actual=checksum(tmp)
                if digest and digest!='sha256:'+actual:
                    tmp.unlink()
                    raise ConnectionError('SHA256 mismatch')
                tmp.replace(path)
                return actual
            except (OSError,http.client.IncompleteRead) as exc:
                if failures>=2 or getattr(exc,'code',500) in (401,403,404):raise
                failures+=1
                j.update(status='Retrying',attempt=failures,speed=0)
                time.sleep(failures)
    finally:tmp.unlink(missing_ok=True)

def baseline(a):
    m=re.search(r'\b[0-9a-f]{64}\b',a.get('proof',''))
    check(m,'لا توجد بصمة محفوظة. أعد التثبيت من صفحة المشروع.')
    return m.group()

def verify(a):
    path=Path(a['path'])
    valid=path.is_file() and not path.is_symlink() and checksum(path)==baseline(a)
    if not a.get('pkg'):
        return dict(ok=valid and os.access(path,os.X_OK),info='AppImage · SHA256')
    pkg=a['pkg']
    state=sp.run(['dpkg-query','-W','-f='+chr(36)+'{Status} '+chr(36)+'{Version}',pkg],capture_output=True,text=True)
    if state.stdout.strip()!='install ok installed '+a['version']:
        return dict(ok=False,blocked=True,info='نسخة النظام مختلفة أو غير مثبّتة. راجع مدير الحزم.')
    details=run(['dpkg','--verify',pkg])
    return dict(ok=not details,info=details[:900] or 'dpkg · الملفات المسجّلة سليمة',cached=valid)

def repair(j,r):
    target()
    a=db('library')[r]
    j['status']='Checking'
    state=verify(a)
    check(not state.get('blocked'),state['info'])
    if state['ok']:return
    path=Path(a['path'])
    wanted=baseline(a)
    if not state.get('cached'):
        data=api(repo(r)+'/releases/tags/'+url.quote(a['tag'],safe=''))
        asset=next((x for x in data['assets'] if x['name']==path.name),None)
        check(asset,'ملف الإصدار الأصلي غير متاح')
        path.parent.mkdir(exist_ok=True,mode=0o700)
        with tempfile.TemporaryDirectory(dir=path.parent) as folder:
            new=Path(folder)/path.name
            download(asset['browser_download_url'],new,j,expected=asset['size'],digest='sha256:'+wanted)
            if not a.get('pkg'):
                inspect_image(new)
                new.chmod(0o700)
            new.replace(path)
    if a.get('pkg'):
        check(package(path)==(a['pkg'],a['version']) and checksum(path)==wanted,'Package mismatch')
        j['status']='Installing'
        native('Reinstall original package '+a['pkg']+' '+a['version']+'? Root scripts will run.')
        run(['pkexec','/usr/bin/apt-get','-y','--no-remove','--reinstall','install',str(path)])
    result=verify(a)
    check(result['ok'],result['info'])
    j.update(proof='تم الإصلاح وإعادة الفحص ✓')
def run(args,timeout=1200):
    p=sp.run(args,capture_output=True,text=True,errors='replace',timeout=timeout)
    check(p.returncode==0,(p.stderr or p.stdout or 'Command failed')[-1800:])
    return p.stdout.strip()
def native(message):
    run(['zenity','--question','--no-markup','--title=OpenShelf','--text='+message],300)
def target():
    check(OS['ID']=='ubuntu' and os.getuid()!=0,'Requires an Ubuntu desktop user')
def package(path):
    name,arch,v=[run(['dpkg-deb','-f',str(path),k]) for k in ('Package','Architecture','Version')]
    check(re.fullmatch('[a-z0-9][a-z0-9+.-]+',name) and arch in ('all',ARCH),'Incompatible DEB')
    return name,v
def inspect_image(path):
    with path.open('rb') as f: head=f.read(20)
    check(head[:4]==b'\x7fELF' and head[8:11]==b'AI\x02' and head[5]==1 and
        int.from_bytes(head[18:20],'little')=={'amd64':62,'arm64':183,'i386':3,'armhf':40,'riscv64':243}.get(ARCH),'Incompatible AppImage')
def install(path,r,tag,proof):
    target()
    previous=db('library').get(r,{})
    info=dict(tag=tag,path=str(path),proof=proof)
    if path.suffix.lower()=='.deb':
        name,v=package(path)
        check(not previous or previous.get('pkg')==name,'Remove previous format first')
        existing=sp.run(['dpkg-query','-W',name],capture_output=True,text=True)
        check(previous or existing.returncode!=0,'Already managed outside OpenShelf')
        plan=run(['apt-get','-s','--no-remove','install',str(path)])
        native(f'{r} • {tag}\n{name} {v}\n{proof}\nSystem access including root scripts. Only approve trusted publishers.\n'+plan[-1000:])
        flags=[]
        if previous and sp.run(['dpkg','--compare-versions',v,'lt',previous['version']]).returncode==0:
            native('Downgrade '+name+' to '+v+'? Older versions can contain security issues.')
            flags=['--allow-downgrades']
        run(['pkexec','/usr/bin/apt-get','-y','--no-remove',*flags,'install',str(path)])
        info.update(pkg=name,version=v)
    else:
        inspect_image(path)
        check(not previous.get('pkg'),'Remove DEB first')
        native(f'{r} • {tag}\n{proof}\nAllow executable AppImage? Runs with your user permissions.')
        path.chmod(0o700)
    with lock:
        lib=db('library')
        lib[r]=info
        db('library',lib)
def build(path,kind,j):
    target()
    check(kind in ('node','python') and HOST['build'],'Install podman first')
    image,cmd={'node':('node:22-bookworm','npm ci && npm run build && cp -r dist /out/'),
        'python':('python:3.12-slim','python -m pip wheel --no-deps . -w /out')}[kind]
    dest=HOME/('build-'+secrets.token_hex(6))
    dest.mkdir()
    native('Build source in rootless Podman? Network enabled for dependencies. Output: '+str(dest))
    j['status']='Building'
    run(['podman','run','--rm','--cap-drop=all','--security-opt=no-new-privileges','--pids-limit=256',
         '--memory=2g','--cpus=2','-v',str(path)+':/source.tar.gz:ro','-v',str(dest)+':/out',
         'docker.io/library/'+image,'sh','-ec','mkdir /src; cd /src; tar xzf /source.tar.gz --strip-components=1; '+cmd])
    j['path']=str(dest)
def worker(j,r,d):
    try:
        j['status']='Downloading'
        mode=d['mode']
        if mode=='repair':
            repair(j,r)
            j['status']='Done'
            return
        folder=HOME/secrets.token_hex(10)
        folder.mkdir()
        tag=d['tag']
        if mode in ('source','node','python'):
            ext='zip' if d.get('zip') else 'tar.gz'
            check(mode=='source' or ext=='tar.gz','Invalid build input')
            path=folder/('source.'+ext)
            link='https://github.com/'+r+'/archive/'+url.quote(tag,safe='')+'.'+ext
            j['sha256']=download(link,path,j)
            j['path']=str(path)
            if mode!='source':build(path,mode,j)
        else:
            files=next(x['files'] for x in releases(r,d['page']) if x['tag']==tag)
            a=next(x for x in files if x['name']==d['name'])
            check(not re.search(r'[\x00-\x1f\u202a-\u202e\u2066-\u2069]',a['name']),'Unsafe filename')
            check(Path(a['name']).name==a['name'] and a['name'] not in ('.','..'),'Invalid filename')
            j['total']=a['size']
            path=folder/a['name']
            digest=download(a['url'],path,j,expected=a['size'],digest=a['digest'])
            check(path.stat().st_size==a['size'],'Size mismatch')
            proof='SHA256 '+digest+' (no publisher digest)'
            if a['digest']:
                check(a['digest']=='sha256:'+digest,'Digest mismatch')
                proof='GitHub SHA256 ✓ '+digest
            sig=next((x for x in files if x['name'] in (a['name']+'.asc',a['name']+'.sig')),None)
            keyring=HOME/'keys'/(r+'.gpg')
            if sig and keyring.is_file():
                download(sig['url'],folder/'signature.bin',{},2000000)
                run(['gpgv','--keyring',str(keyring),str(folder/'signature.bin'),str(path)])
                proof+=' • GPG ✓'
            elif keyring.is_file() and mode=='install':raise ValueError('Pinned signature missing')
            else:proof+=' • Publisher signature unchecked'
            j.update(path=str(path),proof=proof,sha256=digest)
            if mode=='install':
                j['status']='Installing'
                install(path,r,tag,proof)
        j['status']='Done'
    except Exception as e:
        if 'path' not in j and 'folder' in locals():shutil.rmtree(folder,ignore_errors=True)
        j.update(status='Failed',error=str(e) or 'Asset unavailable')
    finally:
        with lock:
            if j.get('hidden'):return
            db('history',dict(list({**db('history'),j['id']:j}.items())[-80:]))
removing=threading.Event()
removed=threading.Event()
def clear_history(one=None):
    with lock:
        saved=db('history')
        for k,j in list({**saved,**jobs}.items()):
            if (not one or k==one) and j['status'] in ('Done','Failed'):
                j["hidden"]=True
                saved.pop(k,None)
                jobs.pop(k,None)
        db('history',saved)
    return True

def purge_store():
    target()
    check(BASE==Path('/usr/share/openshelf'),'متاح للنسخة المثبتة فقط')
    check(HOME==Path.home()/'.local/share/openshelf' and not HOME.is_symlink() and HOME.resolve()==HOME,'Unexpected storage path')
    with lock:
        check(not any(j['status'] not in ('Done','Failed') for j in jobs.values()),'انتظر اكتمال العمليات أو ألغها')
        native('إزالة OpenShelf نهائيًا وحذف إعداداته وسجلاته؟\nسيتم الاحتفاظ بالتنزيلات وملفات المستخدم والتطبيقات الأخرى في مجلد منفصل داخل مجلدك الشخصي.')
        removing.set()
    try:
        run(['pkexec','/usr/bin/dpkg','--purge','openshelf'])
    except Exception:
        removing.clear()
        raise
    removed.set()
    return True

def clean_data():
    # Preserve downloaded packages, active AppImages, keys and any unknown files.
    dest=HOME.with_name('OpenShelf-files-'+secrets.token_hex(4))
    HOME.rename(dest)
    (dest/'.lock').unlink(missing_ok=True)
    for suffix in ('','-wal','-shm','-journal'):
        p=dest/('data.db'+suffix)
        if not p.is_dir():p.unlink(missing_ok=True)
    if not any(dest.iterdir()):dest.rmdir()
    elif (Path.home()/'Downloads').is_dir():
        try:dest.rename(Path.home()/'Downloads'/dest.name)
        except OSError:pass

def valid_icon(r,src):
    root='https://raw.githubusercontent.com/'+r+'/'
    src=src.replace('https://github.com/'+r+'/blob/',root)
    u=url.urlsplit(url.urljoin(root+'HEAD/',src.lstrip('/')))
    if not (u.scheme=='https' and u.netloc=='raw.githubusercontent.com' and u.path.lower().startswith('/'+r.lower()+'/')):return
    path=url.unquote(u.path)
    if '..' in path.split('/') or re.search(r'badge|sponsor|partner|banner|shield|screenshot|/node_modules/|vendor/',path,re.I):return
    name=path.split('/')[-1].lower()
    app=re.escape(r.split('/')[1].lower())
    if re.fullmatch(r'(?:(?:'+app+r'[-_.]?)?(?:app[-_]?)?(?:logo|icon|favicon|appicon|ic_launcher)(?:[-_.@](?:light|dark|color|round|\d+(?:x\d*)?))*|'+app+r')\.(?:webp|svg|png|jpe?g)',name):
        return u.geturl()

def discover(r,deep=False):
    repo(r)
    key='image:'+r
    old=db(key)
    if old and old['until']>time.time() and (old['urls'] or old['deep'] or not deep):return old['urls']
    links=[]
    try:
        with net.urlopen('https://raw.githubusercontent.com/'+r+'/HEAD/README.md',timeout=5) as res:
            md=res.read(100000).decode(errors='replace')
        for x in re.findall(r'(?i)(?:<img\b[^>]*?\bsrc=["\x27]|!\[[^\]]*\]\()([^"\x27\s)]+)',md):
            u=valid_icon(r,x)
            if u and u not in links:links.append(u)
    except (OSError,ValueError):pass
    if deep and not links:
        try:
            tree=api(repo(r)+'/git/trees/HEAD?recursive=1',86400)
            for entry in sorted(tree['tree'],key=lambda x:len(x['path'])):
                if entry['type']!='blob' or entry.get('size',0)>1500000:continue
                u=valid_icon(r,url.quote(entry['path']))
                if u:links.append(u)
                if len(links)==3:break
        except (OSError,ValueError,KeyError):pass
    links=links[:3]
    if not removing.is_set():db(key,dict(until=time.time()+(604800 if links else 14400),urls=links,deep=deep))
    return links

def cache_clear():
    with lock,sqlite3.connect(HOME/'data.db') as c:
        c.execute("DELETE FROM data WHERE k LIKE 'image:%' OR k LIKE 'cache:%'")
    return True


def dispatch(d):
    op=d['op']
    check(not removing.is_set(),'إزالة المتجر جارية')
    if op=='purge':return purge_store()
    if op=='clearCache':return cache_clear()
    if op=='clearHistory':return clear_history(d.get('id'))
    if op=='icon':return discover(d['r'],bool(d.get('deep')))
    if op=='reveal':
        entry={**db('history'),**jobs}[d['id']]
        file=Path(entry['path'])
        check(HOME.resolve() in file.resolve().parents,'Invalid file')
        run(['xdg-open',str(file if file.is_dir() else file.parent)])
        return True
    if op=='retry':
        entry={**db('history'),**jobs}[d['id']]
        check(entry['status']=='Failed' and entry.get('request'),'لا يوجد طلب محفوظ')
        d=dict(entry['request'])
        op='job'

    if op=='selfUpdate':return db('selfUpdate',d['value'])
    if op=='state':
        with lock:return dict(host=HOST,selfUpdate=db('selfUpdate'),library=db('library'),jobs={k:v.copy() for k,v in {**db('history'),**jobs}.items()},prefs=db('prefs'))
    if op=='ping':return True
    if op=='save':return db('prefs',d['prefs'])
    if op in ('pause','resume'):
        j=jobs[d['id']]
        check(j['status'] in ('Downloading','Retrying','Paused'),'انتهت مرحلة التنزيل')
        j['pause']=op=='pause'
        return True
    if op=='cancel':
        jobs[d['id']]['cancel']=True
        return True
    if op=='folder':
        sp.Popen(['xdg-open',str(HOME)])
        return True
    if op=='search':
        params=url.urlencode(dict(q=d['q']+' archived:false fork:false',sort=d['sort'],per_page=max(24,min(96,int(d.get('count',72)))),page=int(d['page'])))
        return [summary(x) for x in api('search/repositories?'+params)['items']]
    r=d['r']
    base=repo(r)
    if op=='info':
        m=api(base)
        return dict(**summary(m),branch=m['default_branch'])
    if op=='readme':
        import base64
        return base64.b64decode(api(base+'/readme',86400)['content']).decode(errors='replace')[:60000]
    if op=='releases':return releases(r,int(d['page']))
    if op=='verify':return verify(db('library')[r])
    if op=='repair':
        d=dict(mode='repair',tag=db('library')[r]['tag'],name='إصلاح التطبيق')
        op='job'
    if op=='job':
        with lock:
            check(not removing.is_set(),'Closing')
            key=secrets.token_hex(6)
            jobs[key]=dict(request=d,id=key,r=r,tag=d['tag'],name=d.get('name') or d['mode'],status='Queued',bytes=0)
        queue.submit(worker,jobs[key],r,d)
        return key
    target()
    with lock:
        lib=db('library')
        a=lib[r]
        if op=='remove':
            native('Remove '+r+' '+a.get('pkg','AppImage')+'?')
            if 'pkg' in a:
                plan=run(['apt-get','-s','remove',a['pkg']])
                check(sum(line.startswith('Remv ') for line in plan.splitlines())==1,'Review dependencies manually')
                run(['pkexec','/usr/bin/apt-get','-y','remove',a['pkg']])
            else:Path(a['path']).unlink(missing_ok=True)
            del lib[r]
            db('library',lib)
        elif op=='launch':
            if 'pkg' in a:
                desktop=next((x for x in run(['dpkg','-L',a['pkg']]).splitlines() if x.startswith('/usr/share/applications/') and x.endswith('.desktop')),None)
                check(desktop,'No desktop entry. Use terminal.')
                sp.Popen(['gio','launch',desktop])
            else:
                env=os.environ.copy()
                env.pop('OPENSHELF_TOKEN',None)
                sp.Popen([a['path']],env=env)
        else:raise ValueError('Unknown action')
    return True

last_seen=time.monotonic()
class Handler(http.server.BaseHTTPRequestHandler):
    def reply(self,body,mime='application/json',status=200):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'self'; connect-src 'self' https://api.github.com; img-src 'self' https://avatars.githubusercontent.com https://github.com https://objects.githubusercontent.com https://raw.githubusercontent.com https://github.com https://user-images.githubusercontent.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        pages={'/updater.js':('updater.js','text/javascript'),'/sound.js':('sound.js','text/javascript'),'/extras.js':('extras.js','text/javascript'),'/motion.css':('motion.css','text/css'),'/':('index.html','text/html; charset=utf-8'),'/ui.js':('ui.js','text/javascript'),'/logo.png':('logo.png','image/png')}
        if self.path not in pages:return self.send_error(404)
        file,mime=pages[self.path]
        self.reply((BASE/file).read_bytes(),mime)
    def do_POST(self):
        host='127.0.0.1:'+str(self.server.server_port)
        if self.headers.get('Host')!=host or self.headers.get('Origin')!='http://'+host or self.headers.get('X-Shelf')!=TOKEN:return self.send_error(403)
        try:
            n=int(self.headers['Content-Length'])
            check(0<n<2000000,'Bad request size')
            global last_seen
            last_seen=time.monotonic()
            result=dispatch(json.loads(self.rfile.read(n)))
            self.reply(json.dumps(result).encode())
        except Exception as e:self.reply(json.dumps({'error':str(e)}).encode(),status=400)
    def log_message(self,*args):pass
if __name__=='__main__':
    import fcntl
    session=(HOME/'.lock').open('a')
    try:fcntl.flock(session,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        sp.run(['zenity','--info','--text=OpenShelf مفتوح بالفعل'])
        sys.exit(0)
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
    link='http://127.0.0.1:'+str(server.server_port)+'/#'+TOKEN
    if '--headless' in sys.argv:
        print(link,flush=True)
        server.serve_forever()
    else:
        from desktop import open_window
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            open_window(link,lambda:removing.is_set() or any(j['status'] not in ('Done','Failed') for j in jobs.copy().values()),stop=removed)
        finally:
            server.shutdown()
            server.server_close()
            if removed.is_set():clean_data()

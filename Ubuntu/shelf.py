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
# Explore/search runs on a ready-made index built server-side by the
# OpenShelf repository workflow (tools/build_explore_index.py), never on the
# GitHub Search API from this device: that per-IP quota caused empty
# category pages with 403 errors.  No account or token is involved; the
# index is public descriptive metadata only and nothing in it is executed.
EXPLORE_URL='https://raw.githubusercontent.com/superasser43-cmyk/OpenShelf/HEAD/explore-index.json'
EXPLORE_MAX_AGE=12*3600
jobs={}
class _JobQueue:
    """Serial job queue with priorities: queued jobs can be boosted."""
    def __init__(self):
        self.items=[];self.cond=threading.Condition();self.seq=0
        threading.Thread(target=self._run,daemon=True).start()
    def submit(self,fn,j,r,d):
        with self.cond:
            self.seq+=1
            self.items.append([-int(j.get('priority',0)),self.seq,fn,j,r,d])
            self.cond.notify()
    def boost(self,job_id):
        with self.cond:
            for item in self.items:
                if item[3].get('id')==job_id:
                    item[0]=-99;item[3]['priority']=99
                    return True
        return False
    def _run(self):
        while True:
            with self.cond:
                while not self.items:self.cond.wait()
                self.items.sort(key=lambda x:(x[0],x[1]))
                _,_,fn,j,r,d=self.items.pop(0)
            if not j.get('cancel'):
                fn(j,r,d)
queue=_JobQueue()
lock=threading.RLock()
def check(ok,msg):
    if not ok: raise ValueError(msg)
install_lock=threading.Lock()
def _fsync_file(path):
    try:
        with Path(path).open('rb') as f:os.fsync(f.fileno())
    except OSError:pass
def _atomic_replace(tmp,dest):
    _fsync_file(tmp)
    Path(tmp).replace(dest)
    try:
        fd=os.open(Path(dest).parent,os.O_RDONLY)
        try:os.fsync(fd)
        finally:os.close(fd)
    except OSError:pass
def persist_job(j):
    with lock:
        db('history',dict(list({**db('history'),j['id']:j}.items())[-80:]))
def db(key,value=None):
    with lock,sqlite3.connect(HOME/'data.db') as conn:
        conn.execute('create table if not exists data(k text primary key,v text)')
        if value is not None:
            conn.execute('insert or replace into data values(?,?)',(key,json.dumps(value)))
        row=conn.execute('select v from data where k=?',(key,)).fetchone()
        return json.loads(row[0]) if row else {}
def github_error(e):
    """Arabic message for a GitHub API failure, with the retry time if known.

    Only used for single-project details/releases now; explore never calls
    the Search API, so it cannot hit this limit.
    """
    headers=getattr(e,'headers',None) or {}
    limited=e.code in (403,429) and (str(headers.get('X-RateLimit-Remaining'))=='0'
        or headers.get('Retry-After') or e.code==429)
    if limited:
        when=''
        retry=headers.get('Retry-After')
        reset=headers.get('X-RateLimit-Reset')
        try:
            stamp=time.time()+int(retry) if retry and str(retry).isdigit() else int(reset)
            when=' جرّب تاني بعد حوالي الساعة '+time.strftime('%H:%M',time.localtime(stamp))+'.'
        except (TypeError,ValueError,OverflowError,OSError):
            when=' جرّب تاني بعد شوية.'
        return 'وصلنا لحد طلبات GitHub المؤقت لبيانات المشروع ده.'+when+' الاستكشاف والبحث شغالين عادي من فهرس المتجر.'
    if e.code==404:
        return 'المشروع ده مش موجود على GitHub أو بقى خاص.'
    return 'GitHub رد بخطأ '+str(e.code)+'، جرّب تاني بعد شوية.'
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
        raise ValueError(github_error(e)) from e
    db(key,dict(until=time.time()+ttl,data=data))
    return data
def repo(r):
    check(re.fullmatch(r'[A-Za-z0-9_-][\w.-]*/[A-Za-z0-9_-][\w.-]*',r,re.ASCII),'Invalid owner/project')
    return 'repos/'+r
def summary(m):
    return dict(id=m['full_name'],desc=m['description'],stars=m['stargazers_count'],
        license=(m.get('license') or {}).get('spdx_id'),updated=m['pushed_at'],archived=m['archived'],
        topics=m.get('topics',[]),language=m.get('language'),
        avatar=(m.get('owner') or {}).get('avatar_url'),created=m.get('created_at'))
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

class _RangeUnsupported(Exception):
    pass

class _RateLimiter:
    """Shared token bucket so the optional speed cap covers all segments."""
    def __init__(self,rate):
        self.rate=rate or 0
        self.lock=threading.Lock()
        self.next_at=0.0
    def wait(self,nbytes,j):
        if not self.rate:return
        with self.lock:
            now=time.monotonic()
            start=max(now,self.next_at)
            self.next_at=start+nbytes/self.rate
            delay=start-now
        while delay>0:
            check(not j.get('cancel'),'Cancelled')
            step=min(delay,.2)
            time.sleep(step);delay-=step

def _wait_if_paused(j):
    while j.get('pause') and not j.get('cancel'):
        j.update(status='Paused',speed=0)
        time.sleep(.15)
    check(not j.get('cancel'),'Cancelled')

def _segment_plan(total,connections):
    """Adaptive connection count and segment size for work stealing.

    More segments than connections means a slow segment only holds its own
    small piece while free workers pull the next segments, so the remaining
    work is redistributed instead of waiting on one straggler.
    """
    if connections and connections>0:
        conn=max(1,min(16,int(connections)))
    elif total<16*1024**2:conn=4
    elif total<64*1024**2:conn=8
    else:conn=16
    seg=max(512*1024,min(4*1024**2,-(-total//(conn*8))))
    return conn,seg

def _parts_dir(path,link):
    key=hashlib.sha256((link+'\n'+path.name).encode()).hexdigest()[:20]
    return path.parent/('.openshelf-parts-'+key)

def _download_segmented(link,path,j,limit,total,etag,digest,connections,limiter):
    conn,seg_size=_segment_plan(total,connections)
    count=-(-total//seg_size)
    parts=_parts_dir(path,link)
    parts.mkdir(parents=True,exist_ok=True,mode=0o700)
    meta_file=parts/'meta.json'
    meta=dict(total=total,etag=etag,segment_size=seg_size,digest=digest)
    try:
        old=json.loads(meta_file.read_text())
    except (OSError,ValueError):
        old=None
    if old!=meta:
        # A different file/version must never reuse old segments.
        for stale in parts.glob('seg-*'):stale.unlink(missing_ok=True)
        _mtmp=parts/'meta.json.tmp';_mtmp.write_text(json.dumps(meta));_atomic_replace(_mtmp,meta_file)
    def seg_len(i):return min(seg_size,total-i*seg_size)
    def seg_path(i):return parts/f'seg-{i:06d}.part'
    done={i for i in range(count)
          if seg_path(i).is_file() and seg_path(i).stat().st_size==seg_len(i)}
    progress=dict(bytes=sum(seg_len(i) for i in done),active=0,
                  started=time.monotonic(),last_t=time.monotonic(),
                  last_bytes=sum(seg_len(i) for i in done),speed=0)
    plock=threading.Lock()
    def report(extra=0):
        with plock:
            now=time.monotonic()
            current=progress['bytes']+extra
            if now-progress['last_t']>=.25:
                inst=(current-progress['last_bytes'])/max(.01,now-progress['last_t'])
                progress['speed']=inst if not progress['speed'] else .6*progress['speed']+.4*inst
                progress['last_t']=now;progress['last_bytes']=current
            elapsed=max(.01,now-progress['started'])
            j.update(status='Paused' if j.get('pause') else 'Downloading',
                     bytes=current,total=total,speed=int(progress['speed']),
                     avg_speed=int(current/elapsed),connections=progress['active'])
    report()
    pending=[i for i in range(count) if i not in done]
    pending_lock=threading.Lock()
    errors=[]
    def take():
        with pending_lock:
            return pending.pop(0) if pending else None
    def fetch_segment(i):
        start,end=i*seg_size,i*seg_size+seg_len(i)-1
        for attempt in range(5):
            _wait_if_paused(j)
            tmp=parts/f'seg-{i:06d}.tmp'
            try:
                headers={'Range':f'bytes={start}-{end}'}
                if etag:headers['If-Range']=etag
                with net.urlopen(net.Request(link,headers=headers),timeout=30) as res:
                    check(res.url.startswith('https://') or res.url.startswith('http://127.0.0.1'),'HTTPS required')
                    if getattr(res,'status',200)!=206:
                        raise _RangeUnsupported('server ignored Range')
                    meta_h=getattr(res,'headers',{}) or {}
                    check(meta_h.get('Content-Range','').startswith(f'bytes {start}-{end}/'),
                          'Invalid partial response')
                    got=0
                    with tmp.open('wb') as out:
                        while True:
                            _wait_if_paused(j)
                            block=res.read(262144)
                            if not block:break
                            got+=len(block)
                            check(got<=seg_len(i),'Segment too large')
                            limiter.wait(len(block),j)
                            out.write(block)
                            report(got)
                check(got==seg_len(i),'Incomplete segment')
                _atomic_replace(tmp,seg_path(i))
                with plock:progress['bytes']+=seg_len(i)
                report()
                return
            except _RangeUnsupported:
                tmp.unlink(missing_ok=True)
                raise
            except Exception as exc:
                tmp.unlink(missing_ok=True)
                if j.get('cancel') or attempt==4:raise
                j.update(status='Retrying',attempt=attempt+1)
                delay=min(8,2**attempt)
                while delay>0 and not j.get('cancel'):
                    time.sleep(min(delay,.2));delay-=.2
    def worker_thread():
        while not errors:
            i=take()
            if i is None:return
            with plock:progress['active']+=1
            try:
                fetch_segment(i)
            except BaseException as exc:  # surfaced after threads join
                with plock:errors.append(exc)
            finally:
                with plock:progress['active']-=1
                report()
    threads=[threading.Thread(target=worker_thread,daemon=True)
             for _ in range(min(conn,max(1,len(pending))))]
    for t in threads:t.start()
    for t in threads:t.join()
    check(not j.get('cancel'),'Cancelled')
    if errors:
        # Completed segments stay on disk: a retry resumes from them.
        raise errors[0]
    j.update(status='Checking',speed=0,connections=0)
    tmp=path.parent/('.part-'+secrets.token_hex(8))
    try:
        with tmp.open('wb') as out:
            for i in range(count):
                with seg_path(i).open('rb') as seg:
                    shutil.copyfileobj(seg,out,1048576)
        check(tmp.stat().st_size==total,'Incomplete file')
        actual=checksum(tmp)
        if digest and digest!='sha256:'+actual:
            shutil.rmtree(parts,ignore_errors=True)
            raise ConnectionError('SHA256 mismatch')
        _atomic_replace(tmp,path)
    finally:
        tmp.unlink(missing_ok=True)
    shutil.rmtree(parts,ignore_errors=True)
    j.update(bytes=total,total=total)
    return actual

def _download_single(link,path,j,limit,expected,digest,limiter,first=None):
    """Original single-stream path, also the safe fallback when the server
    does not support Range (or answers 200 instead of 206)."""
    tmp=path.parent/('.part-'+secrets.token_hex(8))
    failures=0
    etag=None
    started=time.monotonic();start_bytes=0
    try:
        while True:
            _wait_if_paused(j)
            offset=tmp.stat().st_size if tmp.exists() else 0
            headers={}
            if offset and (etag or digest):
                headers['Range']=f'bytes={offset}-'
                if etag:headers['If-Range']=etag
            j.update(status='Downloading',speed=0,connections=1)
            try:
                res=first;first=None
                if res is None:
                    res=net.urlopen(net.Request(link,headers=headers),timeout=24)
                with res:
                    check(res.url.startswith('https://') or res.url.startswith('http://127.0.0.1'),'HTTPS required')
                    meta=getattr(res,'headers',{}) or {}
                    if getattr(res,'status',200)==206:
                        check('Range' in headers and meta.get('Content-Range','').startswith(f'bytes {offset}-'),'Invalid partial response')
                    else:offset=0
                    etag=meta.get('ETag')
                    length=int(meta.get('Content-Length',0) or 0)
                    total=expected or (offset+length if length else 0)
                    check(total<=limit,'File too large')
                    if total:check(shutil.disk_usage(path.parent).free>total-offset,'مساحة التخزين غير كافية')
                    j.update(total=total,bytes=offset)
                    start=time.monotonic();start_bytes=offset
                    with tmp.open('ab' if offset else 'wb') as out:
                        while not j.get('pause'):
                            check(not j.get('cancel'),'Cancelled')
                            block=res.read(131072)
                            if not block:break
                            check(out.tell()+len(block)<=limit,'File too large')
                            limiter.wait(len(block),j)
                            out.write(block)
                            elapsed=max(.1,time.monotonic()-start)
                            j.update(bytes=out.tell(),
                                     speed=int((out.tell()-offset)/elapsed),
                                     avg_speed=int((out.tell()-start_bytes)/max(.1,time.monotonic()-started)))
                    if j.get('pause') and (not total or tmp.stat().st_size<total):continue
                check(not j.get('cancel'),'Cancelled')
                if total and tmp.stat().st_size!=total:raise ConnectionError('Incomplete file')
                j.update(status='Checking',speed=0,connections=0)
                actual=checksum(tmp)
                if digest and digest!='sha256:'+actual:
                    tmp.unlink()
                    raise ConnectionError('SHA256 mismatch')
                _atomic_replace(tmp,path)
                return actual
            except (OSError,http.client.IncompleteRead) as exc:
                if failures>=2 or getattr(exc,'code',500) in (401,403,404):raise
                failures+=1
                j.update(status='Retrying',attempt=failures,speed=0)
                time.sleep(failures)
    finally:tmp.unlink(missing_ok=True)

def download(link,path,j,limit=8*1024**3,expected=None,digest=None):
    """Download with parallel Range segments when the server supports it.

    This saturates the available line better on large files; it cannot
    exceed the speed of the user's internet connection.  Falls back to a
    single stream when Range is unsupported.  Completed segments persist
    next to the destination, so pausing, closing the app, or a failed
    segment resumes without re-downloading healthy parts.  Size and
    SHA256 (when the publisher provides one) are verified before the
    file is moved into place.
    """
    p=url.urlsplit(link)
    check(p.scheme=='https' and p.netloc in ('github.com','codeload.github.com'),'Invalid download host')
    check(not path.exists() and not path.is_symlink(),'Destination exists')
    connections=j.get('connections',0)
    limiter=_RateLimiter(int(j.get('rate_limit') or 0))
    threshold=4*1024**2
    if connections==1 or (expected and expected<threshold):
        return _download_single(link,path,j,limit,expected,digest,limiter)
    # Probe Range support with a one-byte request.
    try:
        res=net.urlopen(net.Request(link,headers={'Range':'bytes=0-0'}),timeout=24)
    except (OSError,http.client.IncompleteRead):
        return _download_single(link,path,j,limit,expected,digest,limiter)
    meta=getattr(res,'headers',{}) or {}
    if getattr(res,'status',200)!=206:
        # Server ignored Range: stream this very response, no waste.
        return _download_single(link,path,j,limit,expected,digest,limiter,first=res)
    content_range=meta.get('Content-Range','')
    total=expected
    if '/' in content_range and content_range.rsplit('/',1)[1].isdigit():
        total=int(content_range.rsplit('/',1)[1])
    etag=meta.get('ETag')
    res.close()
    if not total or total<threshold:
        return _download_single(link,path,j,limit,expected,digest,limiter)
    check(total<=limit,'File too large')
    check(shutil.disk_usage(path.parent).free>total,'مساحة التخزين غير كافية')
    try:
        return _download_segmented(link,path,j,limit,total,etag,digest,
                                   connections,limiter)
    except _RangeUnsupported:
        return _download_single(link,path,j,limit,expected,digest,limiter)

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
        run(['pkexec','/usr/bin/apt-get','-y','--no-remove','--reinstall','install',str(path)])
    result=verify(a)
    check(result['ok'],result['info'])
    j.update(proof='تم الإصلاح وإعادة الفحص ✓')
def run(args,timeout=1200):
    p=sp.run(args,capture_output=True,text=True,errors='replace',timeout=timeout)
    check(p.returncode==0,(p.stderr or p.stdout or 'Command failed')[-1800:])
    return p.stdout.strip()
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
    check(install_lock.acquire(blocking=False),'في عملية تثبيت تانية شغالة، استنى تخلص الأول')
    try:
        return _install_locked(path,r,tag,proof)
    finally:
        install_lock.release()
def _install_locked(path,r,tag,proof):
    previous=db('library').get(r,{})
    info=dict(tag=tag,path=str(path),proof=proof,
        manifest=dict(type='deb' if path.suffix.lower()=='.deb' else 'appimage',
                      repo=r,tag=tag,file=str(path),created=[str(path)]))
    if path.suffix.lower()=='.deb':
        name,v=package(path)
        check(not previous or previous.get('pkg')==name,'Remove previous format first')
        existing=sp.run(['dpkg-query','-W',name],capture_output=True,text=True)
        check(previous or existing.returncode!=0,'Already managed outside OpenShelf')
        plan=run(['apt-get','-s','--no-remove','install',str(path)])
        flags=[]
        if previous and sp.run(['dpkg','--compare-versions',v,'lt',previous['version']]).returncode==0:
            flags=['--allow-downgrades']
        run(['pkexec','/usr/bin/apt-get','-y','--no-remove',*flags,'install',str(path)])
        info.update(pkg=name,version=v)
        info['manifest'].update(pkg=name,version=v)
    else:
        inspect_image(path)
        check(not previous.get('pkg'),'Remove DEB first')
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
            j.update(status='Downloaded',speed=0,connections=0)
            j['path']=str(path)
            if mode!='source':build(path,mode,j)
            else:j['result']='downloaded'
        else:
            files=next(x['files'] for x in releases(r,d['page']) if x['tag']==tag)
            a=next(x for x in files if x['name']==d['name'])
            check(not re.search(r'[\x00-\x1f\u202a-\u202e\u2066-\u2069]',a['name']),'Unsafe filename')
            check(Path(a['name']).name==a['name'] and a['name'] not in ('.','..'),'Invalid filename')
            j['total']=a['size']
            check(shutil.disk_usage(folder).free>a['size']*2,
                  'مساحة القرص مش كافية للتنزيل والتثبيت بأمان')
            path=folder/a['name']
            j.update(dest=str(path),expected_size=a['size'],digest=a['digest'])
            persist_job(j)
            digest=download(a['url'],path,j,expected=a['size'],digest=a['digest'])
            j.update(status='Downloaded',speed=0,connections=0,bytes=a['size'])
            persist_job(j)
            j['status']='Checking'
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
                check(not j.get('cancel'),'Cancelled')
                j['status']='Installing'
                persist_job(j)
                install(path,r,tag,proof)
                j['result']='installed'
            else:
                j['result']='downloaded'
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
    # Next explore re-downloads the index; the bundled copy covers the gap.
    (HOME/'explore-index.json').unlink(missing_ok=True)
    return True

def valid_explore_index(data):
    return isinstance(data,dict) and data.get('version')==1 \
        and isinstance(data.get('items'),list) and len(data['items'])>=50 \
        and isinstance(data.get('categories'),list) and len(data['categories'])>=10 \
        and all(isinstance(x,dict) and re.fullmatch(r'[\w.-]+/[\w.-]+',x.get('id') or '')
                for x in data['items'][:200])

def _read_explore_index(path):
    try:
        data=json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError,ValueError):
        return None
    return data if valid_explore_index(data) else None

def explore_index(refresh=True):
    """Last good index: fresh download, else the saved file, else bundled.

    A failed refresh never destroys the saved copy: the download is
    validated first and swapped in atomically.  The UI shows the index
    generation date, so a saved copy is never presented as live search.
    """
    saved=HOME/'explore-index.json'
    current=_read_explore_index(saved)
    fresh=False
    try:
        fresh=saved.is_file() and time.time()-saved.stat().st_mtime<EXPLORE_MAX_AGE
    except OSError:
        pass
    if refresh and not fresh:
        try:
            req=net.Request(EXPLORE_URL,headers={'User-Agent':'OpenShelf/1.5'})
            with net.urlopen(req,timeout=10) as res:
                data=json.loads(res.read(8000000))
            check(valid_explore_index(data),'فهرس الاستكشاف اللي وصل ناقص')
            tmp=saved.with_name(saved.name+'.tmp')
            tmp.write_text(json.dumps(data,ensure_ascii=False),encoding='utf-8')
            tmp.replace(saved)
            current=data
        except (OSError,ValueError):
            pass  # keep the last good saved/bundled index
    if current is None:
        current=_read_explore_index(BASE/'explore-index.json') \
            or _read_explore_index(BASE.parent/'explore-index.json')
    check(current is not None,'فهرس الاستكشاف مش متاح دلوقتي، راجع الاتصال وجرّب تاني')
    return current

def explore_search(index,q='',sort='stars',license='',compatible=0,ids=None,now=None):
    """Local search/filter/sort over the index.  No network, no Search API."""
    now=now or time.time()
    topics_wanted=[];words=[]
    for token in str(q or '').split():
        low=token.lower()
        if low.startswith('topic:'):topics_wanted.append(low[6:])
        elif low.startswith('license:'):license=license or low[8:]
        elif low in ('archived:false','fork:false'):continue
        else:words.append(low)
    rows=[]
    for x in index['items']:
        cats=x.get('categories') or [];topics=x.get('topics') or []
        if ids is not None and x['id'] not in ids:continue
        if any(t not in cats and t not in topics for t in topics_wanted):continue
        if license and (x.get('license') or '').lower()!=license.lower():continue
        if compatible and 'ubuntu' not in (x.get('platforms') or []):continue
        if words:
            hay=' '.join([x['id'],x.get('desc') or '',x.get('language') or '',
                          ' '.join(topics),' '.join(cats)]).lower()
            if not all(w in hay for w in words):continue
        rows.append(x)
    def stamp(value):
        try:
            return time.mktime(time.strptime((value or '')[:19],'%Y-%m-%dT%H:%M:%S'))
        except (ValueError,OverflowError):
            return 0
    if sort in ('new','trend'):
        rows=[x for x in rows if stamp(x.get('created'))>now-30*86400]
    keys={'stars':lambda x:(-x.get('stars',0),x['id'].lower()),
          'updated':lambda x:(-stamp(x.get('updated')),-x.get('stars',0)),
          'new':lambda x:(-stamp(x.get('created')),-x.get('stars',0)),
          'trend':lambda x:(-x.get('stars',0),-stamp(x.get('created'))),
          'downloads':lambda x:(-x.get('downloads',0),-x.get('stars',0))}
    rows.sort(key=keys.get(sort,keys['stars']))
    return rows

def explore(d):
    index=explore_index()
    ids=d.get('ids')
    rows=explore_search(index,q=d.get('q',''),sort=d.get('sort','stars'),
        license=d.get('license',''),compatible=int(d.get('compatible') or 0),
        ids=set(ids) if isinstance(ids,list) else None)
    return dict(items=rows,total=len(rows),generated_at=index.get('generated_at'))



# --- Complete uninstall -------------------------------------------------
# Only paths that provably belong to the app are deleted: the package
# itself (apt purge, shared dependencies are left alone), the AppImage
# file OpenShelf stored, desktop/autostart/icon files that reference it,
# and exact-name data/cache/config/state directories under the user's XDG
# roots.  Anything uncertain (symlinks, generic names, paths outside the
# allowed roots) is reported, never guessed-deleted.  User documents and
# anything outside the app's own scope are never touched.
_UNINSTALL_ROOTS=('.config','.cache','.local/share','.local/state')
_GENERIC_NAMES={'','.','..','config','cache','share','state','applications',
                'autostart','icons','data','home','user','default','apps'}

def _candidate_names(r,entry):
    names=set()
    for raw in ((entry.get('manifest') or {}).get('pkg'),entry.get('pkg'),
                r.split('/')[-1]):
        if raw:
            names.add(raw);names.add(raw.lower())
    return {n for n in names if n.lower() not in _GENERIC_NAMES
            and '/' not in n and '\\' not in n}

def _path_size(path):
    total=0
    try:
        if path.is_dir() and not path.is_symlink():
            for f in path.rglob('*'):
                if f.is_file() and not f.is_symlink():
                    total+=f.stat().st_size
        elif path.exists():
            total=path.stat().st_size
    except OSError:
        pass
    return total

def uninstall_plan(r):
    entry=db('library').get(r)
    check(entry,'التطبيق ده مش مثبّت من OpenShelf')
    home=Path.home()
    names=_candidate_names(r,entry)
    items=[];uncertain=[]
    def consider(path,kind):
        path=Path(path)
        if not path.exists() and not path.is_symlink():
            return
        if path.is_symlink():
            uncertain.append(dict(path=str(path),reason='رابط رمزي، مش هنمسحه بالتخمين'))
            return
        try:
            resolved=path.resolve()
        except OSError:
            uncertain.append(dict(path=str(path),reason='تعذّر التحقق من المسار'))
            return
        allowed=[(home/root).resolve() for root in _UNINSTALL_ROOTS]+[HOME.resolve()]
        if not any(resolved==root or root in resolved.parents for root in allowed):
            uncertain.append(dict(path=str(path),reason='بره نطاق بيانات التطبيق'))
            return
        if resolved in allowed or resolved==home.resolve():
            uncertain.append(dict(path=str(path),reason='مسار عام'))
            return
        if any(item['path']==str(path) for item in items):
            return
        items.append(dict(path=str(path),kind=kind,size=_path_size(path)))
    # The stored package file itself (AppImage, or the downloaded DEB copy).
    if entry.get('path'):
        consider(entry['path'],'package-file')
    # Exact-name data/cache/config/state directories.
    for root_name in _UNINSTALL_ROOTS:
        for name in names:
            consider(home/root_name/name,'data')
    # Desktop/autostart entries and icons that belong to the app.
    for folder in (home/'.local/share/applications',home/'.config/autostart'):
        if folder.is_dir():
            for f in folder.glob('*.desktop'):
                if f.stem in names:
                    consider(f,'desktop')
                else:
                    try:
                        text=f.read_text(errors='replace')[:4000]
                    except OSError:
                        continue
                    if entry.get('path') and entry['path'] in text:
                        consider(f,'desktop')
    icons=home/'.local/share/icons'
    if icons.is_dir():
        for f in icons.iterdir():
            if f.is_file() and f.stem in names:
                consider(f,'icon')
    return dict(repo=r,pkg=entry.get('pkg'),
                type=(entry.get('manifest') or {}).get('type')
                     or ('deb' if entry.get('pkg') else 'appimage'),
                items=items,uncertain=uncertain,
                total_size=sum(i['size'] for i in items))

def uninstall_app(r):
    target()
    check(install_lock.acquire(blocking=False),'في عملية تثبيت تانية شغالة')
    try:
        plan=uninstall_plan(r)
        removed=[];failed=[]
        if plan['type']=='deb' and plan['pkg']:
            # Purge only this package; shared dependencies stay for others.
            run(['pkexec','/usr/bin/apt-get','-y','purge',plan['pkg']],1200)
            removed.append(dict(path='حزمة النظام '+plan['pkg'],kind='deb-purge'))
        for item in plan['items']:
            path=Path(item['path'])
            try:
                if path.is_dir() and not path.is_symlink():
                    shutil.rmtree(path)
                else:
                    path.unlink(missing_ok=True)
                removed.append(item)
                parent=path.parent
                if HOME.resolve() in parent.resolve().parents and parent.is_dir() \
                        and not any(parent.iterdir()):
                    parent.rmdir()
            except OSError as e:
                failed.append(dict(path=item['path'],error=str(e)))
        with lock:
            lib=db('library');lib.pop(r,None);db('library',lib)
        return dict(removed=removed,failed=failed,uncertain=plan['uncertain'],
                    total_size=sum(i.get('size',0) for i in removed))
    finally:
        install_lock.release()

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
        check(entry['status'] in ('Failed','Interrupted') and entry.get('request'),'لا يوجد طلب محفوظ')
        d=dict(entry['request'])
        op='job'

    if op=='selfUpdate':return db('selfUpdate',d['value'])
    if op=='state':
        with lock:
            merged={k:v.copy() for k,v in db('history').items()}
            for k,v in merged.items():
                if k not in jobs and v.get('status') in ('Queued','Downloading','Paused','Retrying','Downloaded','Checking','Installing','Building'):
                    v['interrupted_install']=v.get('status')=='Installing'
                    v['status']='Interrupted';v['speed']=0;v['connections']=0
            merged.update({k:v.copy() for k,v in jobs.items()})
            return dict(host=HOST,selfUpdate=db('selfUpdate'),library=db('library'),jobs=merged,prefs=db('prefs'))
    if op=='ping':return True
    if op=='save':return db('prefs',d['prefs'])
    if op in ('pause','resume'):
        j=jobs[d['id']]
        check(j['status'] in ('Downloading','Retrying','Paused'),'انتهت مرحلة التنزيل')
        j['pause']=op=='pause'
        return True
    if op=='cancel':
        j=jobs[d['id']]
        check(j['status'] not in ('Installing','Checking'),
              'التثبيت بدأ فعلًا ومينفعش نلغيه بأمان دلوقتي. استنى يخلص، ولو وقف هنعرض إصلاح آمن.')
        j['cancel']=True
        return True
    if op=='dpkgCheck':
        # Read-only diagnosis after an interrupted DEB install.  We never
        # kill dpkg and never delete its lock files by hand.
        audit=sp.run(['dpkg','--audit'],capture_output=True,text=True,timeout=60)
        sim=sp.run(['apt-get','-s','-f','install'],capture_output=True,text=True,timeout=120)
        return dict(audit=(audit.stdout+audit.stderr).strip()[:2000],
                    simulation=(sim.stdout+sim.stderr).strip()[-2000:],
                    ok=not (audit.stdout+audit.stderr).strip())
    if op=='dpkgRepair':
        target()
        check(install_lock.acquire(blocking=False),'في عملية تثبيت تانية شغالة')
        try:
            run(['pkexec','/usr/bin/apt-get','-f','install'],1200)
        finally:
            install_lock.release()
        audit=sp.run(['dpkg','--audit'],capture_output=True,text=True,timeout=60)
        return dict(ok=not (audit.stdout+audit.stderr).strip(),
                    audit=(audit.stdout+audit.stderr).strip()[:2000])
    if op=='boost':
        return queue.boost(d['id'])
    if op=='folder':
        sp.Popen(['xdg-open',str(HOME)])
        return True
    if op=='uninstallPreview':
        return uninstall_plan(d['r'])
    if op=='uninstall':
        return uninstall_app(d['r'])
    if op=='explore':
        # Local index only; there is deliberately no Search API operation.
        return explore(d)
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
            prefs=db('prefs')
            jobs[key]=dict(request=d,id=key,r=r,tag=d['tag'],name=d.get('name') or d['mode'],
                status='Queued',bytes=0,connections=int(prefs.get('downloadConnections') or 0),
                rate_limit=int(prefs.get('downloadRateLimit') or 0),
                priority=1 if d['mode']=='install' else 0)
            db('history',dict(list({**db('history'),key:jobs[key]}.items())[-80:]))
        queue.submit(worker,jobs[key],r,d)
        return key
    target()
    with lock:
        lib=db('library')
        a=lib[r]
        if op=='remove':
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

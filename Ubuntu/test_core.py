import unittest,tempfile,io,threading,hashlib,json,subprocess
from unittest.mock import patch
from pathlib import Path
from urllib import request,error
import shelf as s

class Core(unittest.TestCase):
 def setUp(self):
    self.temp=tempfile.TemporaryDirectory()
    self.addCleanup(self.temp.cleanup)
    s.HOME=Path(self.temp.name)
 def test_history(self):
    f=s.HOME/'saved.deb'
    f.write_bytes(b'saved')
    s.db('history',{'old':dict(status='Done',path=str(f))})
    with patch.object(s,'jobs',dict(live=dict(status='Paused'),failed=dict(status='Failed'))):
        s.clear_history('failed')
        self.assertIn('old',s.db('history'))
        s.clear_history()
        self.assertEqual(list(s.jobs),['live'])
        self.assertEqual(s.db('history'),{})
        self.assertTrue(f.exists())
 def test_icon_candidates(self):
    for path in ['https://raw.githubusercontent.com/foreign/app/main/logo.png','../other.svg','sponsors/icon.svg','screenshots/logo.png','https://example.org/logo.png']:
        self.assertIsNone(s.valid_icon('org/app',path))
    data=io.BytesIO(b'![Sponsor](sponsor/logo.png) ![Product](./assets/logo.svg)')
    with patch.object(s.net,'urlopen',return_value=data) as fetch:
        for _ in range(2):self.assertEqual(s.discover('org/app'),['https://raw.githubusercontent.com/org/app/HEAD/assets/logo.svg'])
        fetch.assert_called_once()
 def test_tree(self):
    with patch.object(s.net,'urlopen',return_value=io.BytesIO(b'')),patch.object(s,'api',return_value={'tree':[{'type':'blob','path':'assets/app.png'}]}):
        self.assertEqual(s.discover('org/app',True),['https://raw.githubusercontent.com/org/app/HEAD/assets/app.png'])
 def test_purge_preservation(self):
    root=s.HOME
    with patch.object(s,'HOME',root/'openshelf'),patch.object(s.Path,'home',return_value=root):
        s.HOME.mkdir()
        (s.HOME/'user.deb').write_bytes(b'package')
        s.db('prefs',{'dark':True})
        s.clean_data()
        self.assertFalse(s.HOME.exists())
        self.assertEqual(next(root.glob('OpenShelf-files-*/user.deb')).read_bytes(),b'package')
        self.assertFalse(list(root.rglob('data.db')))
 def test_explore_uses_local_index_not_search_api(self):
    index=dict(version=1,generated_at='2026-12-21T00:00:00Z',
      categories=[dict(id='artificial-intelligence')],
      items=[dict(id='a/ai',desc='chat model',stars=50,license='MIT',language='Python',
                  topics=['artificial-intelligence'],categories=['artificial-intelligence'],
                  platforms=['ubuntu'],created='2026-12-20T00:00:00Z',updated='2026-12-21T00:00:00Z'),
             dict(id='b/notes',desc='notes',stars=90,license='GPL-3.0',language='Rust',
                  topics=['notes'],categories=['productivity'],platforms=[],
                  created='2020-01-01T00:00:00Z',updated='2026-12-01T00:00:00Z')])
    with patch.object(s,'explore_index',return_value=index),\
         patch.object(s,'api',side_effect=AssertionError('Search API must not be called')):
        ai=s.dispatch(dict(op='explore',q='topic:artificial-intelligence',sort='stars'))
        self.assertEqual([x['id'] for x in ai['items']],['a/ai'])
        self.assertEqual(ai['generated_at'],'2026-12-21T00:00:00Z')
        text=s.dispatch(dict(op='explore',q='chat',sort='stars'))
        self.assertEqual([x['id'] for x in text['items']],['a/ai'])
        lic=s.dispatch(dict(op='explore',q='',sort='stars',license='mit'))
        self.assertEqual([x['id'] for x in lic['items']],['a/ai'])
        compat=s.dispatch(dict(op='explore',q='',sort='stars',compatible=1))
        self.assertEqual([x['id'] for x in compat['items']],['a/ai'])
        new=s.dispatch(dict(op='explore',q='',sort='trend'))
        self.assertEqual([x['id'] for x in new['items']],['a/ai'])
 def test_no_search_api_or_native_dialogs_in_app(self):
    for name in ('shelf.py','ui.js','extras.js','updater.js'):
        code=(Path(__file__).parent/name).read_text()
        self.assertNotIn('search/repositories',code,name)
        self.assertNotRegex(code,r'(?<![A-Za-z])(window\.)?(confirm|alert|prompt)\s*\(',name)
    self.assertNotIn("'--question'",(Path(__file__).parent/'shelf.py').read_text())
 def test_rate_limit_message_arabic_with_time(self):
    import email.message
    headers=email.message.Message()
    headers['X-RateLimit-Remaining']='0'
    headers['X-RateLimit-Reset']='1797844232'
    err=s.net.HTTPError('https://api.github.com/repos/a/b',403,'rate',headers,None)
    msg=s.github_error(err)
    self.assertIn('حد طلبات GitHub',msg)
    self.assertIn('الساعة',msg)
    self.assertIn('الاستكشاف والبحث شغالين',msg)
 def test_segmented_download_resume_and_fallback(self):
    import http.server,threading as th
    payload=bytes(range(256))*40000  # ~10 MB deterministic
    state=dict(range_hits=0,fail_once=set(),no_range=False)
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            rng=self.headers.get('Range')
            if state['no_range'] or not rng:
                self.send_response(200);self.send_header('Content-Length',str(len(payload)));self.end_headers()
                self.wfile.write(payload);return
            start,end=[int(x) for x in rng.removeprefix('bytes=').split('-')]
            state['range_hits']+=1
            if start in state['fail_once']:
                state['fail_once'].discard(start)
                self.send_response(500);self.send_header('Content-Length','0');self.end_headers();return
            body=payload[start:end+1]
            self.send_response(206)
            self.send_header('Content-Range',f'bytes {start}-{end}/{len(payload)}')
            self.send_header('Content-Length',str(len(body)))
            self.send_header('ETag','"v1"');self.end_headers();self.wfile.write(body)
        def log_message(self,*a):pass
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
    th.Thread(target=server.serve_forever,daemon=True).start()
    self.addCleanup(server.shutdown)
    link=f'http://127.0.0.1:{server.server_port}/app.deb'
    digest='sha256:'+hashlib.sha256(payload).hexdigest()
    # Segmented assembly + one segment fails once and is retried.
    conn,seg=s._segment_plan(len(payload),0)
    self.assertGreaterEqual(conn,4)
    state['fail_once']={seg}  # second segment fails its first attempt
    dest=s.HOME/'app.deb';job=dict(connections=0,rate_limit=0)
    got=s._download_segmented(link,dest,job,8*1024**3,len(payload),'"v1"',digest,0,s._RateLimiter(0))
    self.assertEqual(got,digest.removeprefix('sha256:'))
    self.assertEqual(dest.read_bytes(),payload)
    self.assertFalse(s._parts_dir(dest,link).exists())
    # Resume: pre-seed half the segments, only the rest are fetched.
    dest2=s.HOME/'app2.deb'
    parts=s._parts_dir(dest2,link);parts.mkdir(parents=True)
    (parts/'meta.json').write_text(json.dumps(dict(total=len(payload),etag='"v1"',segment_size=seg,digest=digest)))
    count=-(-len(payload)//seg)
    for i in range(count//2):
        (parts/f'seg-{i:06d}.part').write_bytes(payload[i*seg:(i+1)*seg])
    hits_before=state['range_hits']
    s._download_segmented(link,dest2,dict(),8*1024**3,len(payload),'"v1"',digest,0,s._RateLimiter(0))
    self.assertEqual(dest2.read_bytes(),payload)
    self.assertLessEqual(state['range_hits']-hits_before,count-count//2+1)
    # Fallback: server ignores Range -> single stream still verifies.
    state['no_range']=True
    dest3=s.HOME/'app3.deb'
    got=s._download_single(link,dest3,dict(),8*1024**3,len(payload),digest,s._RateLimiter(0))
    self.assertEqual(dest3.read_bytes(),payload)
 def test_job_status_sequence_and_counters(self):
    # Worker transitions: Downloading -> Downloaded -> Checking -> Installing -> Done
    seen=[]
    a=dict(url='https://github.com/x',name='app_amd64.deb',size=4,digest=None)
    def fake_download(link,path,j,expected=None,digest=None):
        seen.append(j['status']);path.write_bytes(b'1234');return 'ab'*32
    def fake_install(path,r,tag,proof):
        seen.append(j['status'])
    j=dict(id='seq',status='Queued',request=dict(mode='install'))
    with patch.object(s,'releases',return_value=[dict(tag='v1',files=[a])]),\
         patch.object(s,'download',side_effect=fake_download),\
         patch.object(s,'install',side_effect=fake_install):
        s.worker(j,'org/app',dict(mode='install',tag='v1',name='app_amd64.deb',page=1))
    self.assertEqual(seen,['Downloading','Installing'])
    self.assertEqual(j['status'],'Done');self.assertEqual(j['result'],'installed')
    # Interrupted history entries surface for resume, not as live queue.
    s.db('history',{'old':dict(id='old',status='Installing',request=dict(mode='install'))})
    state=s.dispatch(dict(op='state'))
    self.assertEqual(state['jobs']['old']['status'],'Interrupted')
 def test_cache(self):
    s.db('cache:test',{'value':1})
    s.db('prefs',{'keep':True})
    s.cache_clear()
    self.assertFalse(s.db('cache:test'))
    self.assertTrue(s.db('prefs')['keep'])

 def test_selection(self):
    for name in ['app-x86_64.AppImage','test_amd64.deb','example_all.deb','foo-ubuntu24.04-x64.deb']:
        self.assertGreater(s.rank(name,'amd64','24.04'),0,name)
    for name in ['test.deb','x86.deb','cuda-amd64.deb','ubuntu22.04-x64.deb','arm64.deb','arm64-x64.deb','macos-x64.deb','x64.deb.sig','noble-aarch64.deb']:
        self.assertFalse(s.rank(name,'amd64','24.04'),name)
    self.assertTrue(s.rank('noble-aarch64.deb','arm64','24.04'))
 def test_repos(self):
    for r in ['../x','x/.','x/y/z','x/y?x','x/..','https://evil']:
        self.assertRaises(ValueError,s.repo,r)
 def test_db(self):
    s.dispatch(dict(op='save',prefs={'wish':['org/app'],'review':'نعم'}))
    self.assertEqual(s.dispatch(dict(op='state'))['prefs']['review'],'نعم')
 def test_deb(self):
    pkg=s.HOME/'test.deb'
    subprocess.run(['sh','build.sh',str(pkg)],check=True)
    self.assertEqual(s.package(pkg),('openshelf','1.5.2'))
 def test_image(self):
    p=s.HOME/'demo.AppImage'
    p.write_bytes(b'\x7fELF\x02\x01\x01\x00AI\x02'+bytes(7)+b'\x3e\x00')
    with patch.object(s,'ARCH','amd64'):s.inspect_image(p)
    with patch.object(s,'ARCH','arm64'):self.assertRaises(ValueError,s.inspect_image,p)
 def test_worker(self):
    content=b'example fixture'
    for state in ['valid','corrupt','cancel']:
        data=io.BytesIO(content)
        data.url='https://github.com/test'
        name='demo-amd64.deb'
        a=dict(url=data.url,name=name,size=len(content),digest='sha256:'+hashlib.sha256(content).hexdigest())
        if state=='corrupt':a['digest']='sha256:incorrect'
        j=dict(id=state,bytes=0,cancel=state=='cancel')
        with patch.object(s.net,'urlopen',return_value=data),patch.object(s,'releases',return_value=[dict(files=[a],tag='v1')]):
            s.worker(j,'org/app',dict(mode='download',page=1,tag='v1',name=name))
        self.assertEqual(j['status'],'Done' if state=='valid' else 'Failed')
        if state=='valid':self.assertEqual(Path(j['path']).read_bytes(),content)
 def test_pause_and_range(self):
    path=s.HOME/'file'
    j={'status':'Downloading'}
    payload=b'a'*131072+b'end'
    class First(io.BytesIO):
        def read(self,n):
            block=super().read(n)
            j['pause']=True
            return block
    first=First(payload)
    second=io.BytesIO(b'end')
    first.url=second.url='https://github.com/file'
    first.headers={'ETag':'"version"'}
    second.status=206
    second.headers={'Content-Range':'bytes 131072-131074/131075'}
    def resume(_):
        self.assertEqual(j['status'],'Paused')
        self.assertFalse(path.exists())
        j['pause']=False
    with patch.object(s.net,'urlopen',side_effect=[first,second]) as fetch,patch.object(s.time,'sleep',side_effect=resume):
        s.download(first.url,path,j,expected=len(payload))
        self.assertEqual(fetch.call_args.args[0].get_header('Range'),'bytes=131072-')
        self.assertEqual(path.read_bytes(),payload)
 def test_bad_then_good(self):
    a,b=io.BytesIO(b'bad'),io.BytesIO(b'new')
    a.url=b.url='https://github.com/test'
    path=s.HOME/'ok'
    with patch.object(s.net,'urlopen',side_effect=[a,b]),patch.object(s.time,'sleep'):
        s.download(a.url,path,{},digest='sha256:'+hashlib.sha256(b'new').hexdigest())
    self.assertEqual(path.read_bytes(),b'new')
 def test_repair(self):
    path=s.HOME/'app.AppImage'
    data=b'\x7fELF\x02\x01\x01\x00AI\x02'+bytes(7)+b'\x3e\x00'
    resp=io.BytesIO(data)
    resp.url='https://github.com/test'
    path.write_bytes(b'broken')
    rec=dict(path=str(path),tag='v1',proof='SHA256 '+hashlib.sha256(data).hexdigest())
    s.db('library',{'org/app':rec})
    self.assertFalse(s.verify(rec)['ok'])
    assets=[dict(name=path.name,browser_download_url=resp.url,size=len(data))]
    with patch.object(s,'ARCH','amd64'),patch.object(s,'target'),patch.object(s,'api',return_value={'assets':assets}),patch.object(s.net,'urlopen',return_value=resp):
        s.repair({},'org/app')
    self.assertTrue(s.verify(rec)['ok'])
 def test_foreign_version_blocked(self):
    a=dict(path=str(s.HOME/'missing'),pkg='sample',version='1')
    with patch.object(s.sp,'run',return_value=s.sp.CompletedProcess([],0,'install ok installed 2')):
        self.assertTrue(s.verify(a)['blocked'])
 def test_http(self):
    server=s.http.server.ThreadingHTTPServer(('127.0.0.1',0),s.Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    self.addCleanup(server.server_close)
    self.addCleanup(server.shutdown)
    host='http://127.0.0.1:'+str(server.server_port)
    self.assertIn(b'OpenShelf',request.urlopen(host).read())
    for origin,key in [(host,'wrong'),('https://example.org',s.TOKEN),(host,s.TOKEN)]:
        req=request.Request(host,b'{"op":"state"}',{'Origin':origin,'X-Shelf':key})
        if origin==host and key==s.TOKEN:
            self.assertIn('host',json.load(request.urlopen(req)))
        else:self.assertRaises(error.HTTPError,request.urlopen,req)

 def test_corrupt_segment_and_disk_and_cancel_gate(self):
    # Corrupt same-size segment: assembly SHA check catches it and clears
    # poisoned parts so a retry starts clean instead of looping forever.
    payload=b'x'*600000
    dest=s.HOME/'c.deb';link='https://github.com/o/r/releases/download/v1/c.deb'
    parts=s._parts_dir(dest,link);parts.mkdir(parents=True)
    digest='sha256:'+hashlib.sha256(payload).hexdigest()
    conn,seg=s._segment_plan(len(payload),4)
    (parts/'meta.json').write_text(json.dumps(dict(total=len(payload),etag=None,segment_size=seg,digest=digest)))
    count=-(-len(payload)//seg)
    for i in range(count):
        chunk=payload[i*seg:(i+1)*seg]
        (parts/f'seg-{i:06d}.part').write_bytes(b'y'*len(chunk) if i==0 else chunk)
    with self.assertRaises(ConnectionError):
        s._download_segmented(link,dest,dict(),8*1024**3,len(payload),None,digest,4,s._RateLimiter(0))
    self.assertFalse(parts.exists());self.assertFalse(dest.exists())
    # Insufficient disk is refused before downloading/installing.
    a=dict(url='https://github.com/x',name='big_amd64.deb',size=10**12,digest=None)
    j=dict(id='disk',status='Queued',request=dict(mode='install'))
    with patch.object(s,'releases',return_value=[dict(tag='v1',files=[a])]):
        s.worker(j,'org/app',dict(mode='install',tag='v1',name='big_amd64.deb',page=1))
    self.assertEqual(j['status'],'Failed');self.assertIn('مساحة القرص',j['error'])
    # Cancel is refused once installing (dpkg) has started.
    s.jobs['inst']=dict(id='inst',status='Installing')
    try:
        with self.assertRaises(ValueError):
            s.dispatch(dict(op='cancel',id='inst'))
    finally:
        s.jobs.pop('inst',None)
    # Killed during download: partial segments + journal survive, job shows
    # Interrupted and can resume; killed after completion likewise.
    s.db('history',{'k1':dict(id='k1',status='Downloading',request=dict(mode='download')),
                     'k2':dict(id='k2',status='Downloaded',request=dict(mode='install'))})
    state=s.dispatch(dict(op='state'))
    self.assertEqual(state['jobs']['k1']['status'],'Interrupted')
    self.assertEqual(state['jobs']['k2']['status'],'Interrupted')
    self.assertFalse(state['jobs']['k2']['interrupted_install'])


 def test_uninstall_appimage_and_deb_fake_data(self):
    home=s.HOME/'home';home.mkdir()
    appdir=s.HOME/'job1';appdir.mkdir()
    appimage=appdir/'MyApp.AppImage';appimage.write_bytes(b'elf')
    for root in ('.config','.cache','.local/share','.local/state'):
        d=home/root/'myapp';d.mkdir(parents=True);(d/'data.bin').write_bytes(b'x'*10)
    apps=home/'.local/share/applications';apps.mkdir(parents=True)
    (apps/'myapp.desktop').write_text('[Desktop Entry]\nExec='+str(appimage))
    (apps/'other.desktop').write_text('[Desktop Entry]\nExec=/usr/bin/other')
    docs=home/'Documents';docs.mkdir();(docs/'keep.txt').write_text('mine')
    generic=home/'.config'/'config';generic.mkdir();(generic/'keep').write_text('x')
    link=home/'.cache'/'myapp-link'
    try:link.symlink_to(docs,target_is_directory=True)
    except OSError:pass
    s.db('library',{'org/MyApp':dict(tag='v1',path=str(appimage),
        manifest=dict(type='appimage',repo='org/MyApp',file=str(appimage)))})
    with patch.object(s.Path,'home',return_value=home),patch.object(s,'target'):
        plan=s.uninstall_plan('org/MyApp')
        paths={i['path'] for i in plan['items']}
        self.assertIn(str(appimage),paths)
        self.assertIn(str(home/'.config/myapp'),paths)
        self.assertIn(str(apps/'myapp.desktop'),paths)
        self.assertNotIn(str(apps/'other.desktop'),paths)
        report=s.uninstall_app('org/MyApp')
    self.assertFalse(appimage.exists())
    self.assertFalse((home/'.config/myapp').exists())
    self.assertFalse((apps/'myapp.desktop').exists())
    self.assertTrue((apps/'other.desktop').exists())
    self.assertTrue((docs/'keep.txt').exists())
    self.assertTrue((generic/'keep').exists())
    self.assertNotIn('org/MyApp',s.db('library'))
    self.assertGreaterEqual(len(report['removed']),5)
    # DEB: purge only its package, shared deps untouched (no autoremove).
    deb=s.HOME/'job2'/'myapp.deb';deb.parent.mkdir();deb.write_bytes(b'deb')
    cfg=home/'.config/myapp';cfg.mkdir(parents=True);(cfg/'s').write_text('x')
    s.db('library',{'org/MyApp':dict(tag='v1',path=str(deb),pkg='myapp',version='1',
        manifest=dict(type='deb',pkg='myapp',file=str(deb)))})
    calls=[]
    with patch.object(s.Path,'home',return_value=home),patch.object(s,'target'),\
         patch.object(s,'run',side_effect=lambda args,timeout=1200:calls.append(args) or ''):
        s.uninstall_app('org/MyApp')
    self.assertEqual(calls,[['pkexec','/usr/bin/apt-get','-y','purge','myapp']])
    self.assertFalse(cfg.exists());self.assertTrue((docs/'keep.txt').exists())

if __name__=='__main__':unittest.main()

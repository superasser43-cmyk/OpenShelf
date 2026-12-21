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
 def test_batch(self):
    with patch.object(s,'api',return_value={'items':[]}) as fetch:
        s.dispatch(dict(op='search',q='abc',sort='stars',page=1))
        self.assertIn('per_page=72',fetch.call_args.args[0])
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
    self.assertEqual(s.package(pkg),('openshelf','1.5.1'))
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
if __name__=='__main__':unittest.main()

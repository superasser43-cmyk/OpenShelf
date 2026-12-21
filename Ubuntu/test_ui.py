import tempfile, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright
import shelf as s

def mock(path,*args):
    m=dict(full_name='studio/test',description='test <b>description</b>',stargazers_count=199,archived=False,pushed_at='2026-10-11')
    if path.startswith('search'):return {'items':[m]}
    if path.endswith('/readme'): return dict(content='SGVsbG8=')
    if '/releases?' in path:
        return [dict(tag_name='v'+str(i),draft=False,prerelease=False,published_at='2026',body='Changelog',
            assets=[dict(name='test-'+arch+'.deb',size=321,download_count=5,browser_download_url='https://github.com/studio/test/releases/download/asset') for arch in ['arm64','amd64']]) for i in [2,1]]
    return dict(**m,default_branch='main')

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    s.HOME=Path(tmp)
    s.api=mock
    http=s.http.server.ThreadingHTTPServer(('127.0.0.1',0),s.Handler)
    threading.Thread(target=http.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(headless=True)
    p=browser.new_page(viewport={'width':1280,'height':820})
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.set_default_timeout(3000)
    p.goto('http://127.0.0.1:'+str(http.server_port)+'/#'+s.TOKEN)
    p.wait_for_selector('#results .card')
    p.screenshot(path='/tmp/home.png')
    p.click('#results .card')
    p.click('[data-v=versions]')
    p.wait_for_selector('#version')
    assert 'amd64' in p.locator('#versions .panel').inner_text() if s.ARCH=='amd64' else True
    p.select_option('#version','1')
    p.click('[data-a=fav]')
    p.click('[data-v=rating]')
    p.click('[data-a=rate][data-v="4"]')
    p.fill('textarea','local test')
    p.click('[data-a=review]')
    p.wait_for_selector('#toast')
    p.reload()
    p.click('[data-a=wish]')
    p.click('.card')
    p.click('[data-v=rating]')
    assert p.input_value('textarea')=='local test'
    p.set_viewport_size({'width':390,'height':844})
    assert p.evaluate('document.body.scrollWidth')<=390
    assert not errors,errors
    browser.close()
    http.shutdown()
    print('UI passed')

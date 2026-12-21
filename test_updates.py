"""Run from bundle root. Intercept all remote requests with deterministic fixtures."""
import json,sys,shutil,tempfile,threading,zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0,'Ubuntu')
import shelf
def release(v,platform,required=False):
    name=f'OpenShelf-Android-{v}.apk' if platform=='android' else f'openshelf_{v}_all.deb'
    url=f'https://github.com/superasser43-cmyk/OpenShelf/releases/download/v{v}/{name}'
    return dict(tag_name='v'+v,draft=False,prerelease=False,body='[mandatory]' if required else 'optional',
        assets=[dict(size=12000000,state='uploaded',name=name,browser_download_url=url)])
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    shelf.HOME=Path(tmp)
    http=shelf.http.server.ThreadingHTTPServer(('127.0.0.1',0),shelf.Handler)
    threading.Thread(target=http.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(headless=True)
    for platform in ['android','ubuntu']:
        phone=platform=='android'
        page=browser.new_page(viewport={'width':390 if phone else 1280,'height':820})
        page.set_default_timeout(4500)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('dialog',lambda d:d.accept())
        rows=[]
        def handle(route):
            if route.request.url.startswith('http://127.0.0.1:'):return route.continue_()
            if route.request.url=='https://openshelf.invalid/':
                with zipfile.ZipFile('Packages/OpenShelf-Android-1.1.2.apk') as apk:
                    return route.fulfill(content_type='text/html',body=apk.read('assets/index.html').replace(b'__CPU__',b'aarch64'))
            if route.request.url.startswith('https://api.github.com/repos/superasser43-cmyk/OpenShelf/releases?') and rows is not None:
                return route.fulfill(content_type='application/json',headers={'Access-Control-Allow-Origin':'*'},body=json.dumps(rows))
            return route.abort()
        page.route('**/*',handle)
        page.goto('https://openshelf.invalid/' if phone else f'http://127.0.0.1:{http.server_port}/#{shelf.TOKEN}')
        page.click('[data-a=settings]')
        rows=[release('1.10.0',platform),release('2.0.0','ubuntu' if phone else 'android',True)]
        page.click('[data-os=check]')
        page.wait_for_selector('[data-os=later]')
        assert '1.10.0' in page.locator('.os-actions a').first.inner_text()
        page.click('[data-os=later]')
        page.wait_for_selector('#os-source')
        rows.append(release('1.9.0',platform,True))
        page.reload()
        page.wait_for_selector('[data-os=retry]')
        assert page.locator('[data-os=later]').count()==0
        assert '1.9.0' in page.locator('#os-modal').inner_text()
        page.keyboard.press('Escape')
        assert not page.locator('main').is_visible()
        assert page.locator('.os-actions a').first.get_attribute('href').endswith('.apk' if phone else '.deb')
        rows=None
        page.reload()
        page.wait_for_selector('[data-os=retry]')
        assert not page.locator('main').is_visible()
        assert not errors,errors
        print(platform,'optional, skip, mandatory, offline lock passed')
        page.close()
    browser.close()
    http.shutdown()

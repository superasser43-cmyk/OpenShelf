"""Run with xvfb-run -a /usr/bin/python3 test_window.py on Ubuntu."""
import threading
import shelf
from desktop import open_window,GLib

def fixture(request):
    if request['op']=='state':
        return dict(host=shelf.HOST,library={},jobs={},prefs={})
    if request['op']=='explore':return dict(items=[],total=0,generated_at=None)
    return ''
shelf.dispatch=fixture
server=shelf.http.server.ThreadingHTTPServer(('127.0.0.1',0),shelf.Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
passed=[]
def probe(view,window):
    def title(widget,*args):
        if widget.get_title()=='ready':
            passed.append(True)
            window.destroy()
    view.connect('notify::title',title)
    def check():
        view.run_javascript("if(document.querySelector('.card .tile') && document.querySelector('nav button.on'))document.title='ready'",None,None,None)
        return True
    GLib.timeout_add(500,check)
    GLib.timeout_add_seconds(25,window.destroy)
open_window('http://127.0.0.1:'+str(server.server_port)+'/#'+shelf.TOKEN,lambda:False,probe)
server.shutdown()
assert passed,'Window did not render cards'

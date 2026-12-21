import gi
import urllib.parse
gi.require_version("Gtk","3.0")
try:
    gi.require_version("WebKit2","4.1")
except ValueError:
    gi.require_version("WebKit2","4.0")
from gi.repository import Gtk, WebKit2, GLib, Gdk

def open_window(link,active,probe=None,stop=None):
    GLib.set_prgname("openshelf")
    GLib.set_application_name("OpenShelf")
    win=Gtk.Window(title="OpenShelf")
    win.set_default_size(1220,840)
    win.set_icon_name("openshelf")
    win.set_position(Gtk.WindowPosition.CENTER)
    web=WebKit2.WebView.new_with_context(WebKit2.WebContext.new_ephemeral())
    web.get_settings().set_enable_developer_extras(False)
    # Opaque view/window background matching the dark theme (#0d1120) so
    # unpainted tiles during fast scrolling do not flash black.
    rgba=Gdk.RGBA();rgba.parse("#0d1120")
    try:web.set_background_color(rgba)
    except (AttributeError,TypeError):pass
    css=Gtk.CssProvider();css.load_from_data(b"window{background-color:#0d1120}")
    Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(),css,Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
    origin=urllib.parse.urlsplit(link).netloc
    def policy(view,decision,kind):
        if kind not in (WebKit2.PolicyDecisionType.NAVIGATION_ACTION,WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION):
            return False
        action=decision.get_navigation_action()
        uri=action.get_request().get_uri()
        dest=urllib.parse.urlsplit(uri)
        if dest.scheme=="http" and dest.netloc==origin and dest.path=="/":
            return False
        decision.ignore()
        if action.is_user_gesture() and dest.scheme=="https" and dest.hostname in ("github.com","youtube.com","www.youtube.com","youtu.be"):
            Gtk.show_uri_on_window(win,uri,Gtk.get_current_event_time())
        return True
    def closing(*args):
        if active():
            dialog=Gtk.MessageDialog(transient_for=win,modal=True,message_type=Gtk.MessageType.INFO,buttons=Gtk.ButtonsType.OK,text="هناك عمليات جارية. انتظر اكتمالها أو ألغِ التنزيل أولًا.")
            dialog.run()
            dialog.destroy()
            return True
        return False
    web.connect("decide-policy",policy)
    win.connect("delete-event",closing)
    win.connect("destroy",Gtk.main_quit)
    win.add(web)
    win.show_all()
    if stop:
        def check_removed():
            if stop.is_set():
                win.destroy()
                return False
            return True
        GLib.timeout_add(400,check_removed)
    if probe:probe(web,win)
    web.load_uri(link)
    Gtk.main()

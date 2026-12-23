package app.openshelf;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.ConsoleMessage;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * WebView wrapper for the OpenShelf page.
 *
 * Everything here is defensive: a failed asset read, a broken renderer or an
 * unexpected URL shows a message instead of taking the app down.
 */
public final class MainActivity extends Activity {

    private static final String TAG = "OpenShelf";
    private static final String PAGE_ASSET = "index.html";
    private static final String BASE_URL = "https://openshelf.invalid/";
    private static final int BACKGROUND = Color.rgb(14, 18, 32);

    /**
     * The page owns its own back stack: handleBack() closes a sheet, pops a
     * screen, or navigates to openshelf://exit when there is nothing left.
     */
    private static final String BACK_JS =
            "(function(){try{"
                    + "return (typeof window.handleBack==='function')"
                    + "?String(window.handleBack()):'none'"
                    + "}catch(e){return 'error'}})()";

    private WebView webView;
    private View errorView;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        showPage();
    }

    private void showPage() {
        ensureWebView();
        errorView = null;
        setContentView(webView);
        loadPage();
    }

    private void ensureWebView() {
        if (webView != null) return;
        WebView view = new WebView(this);
        try {
            WebSettings settings = view.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            settings.setSupportMultipleWindows(false);
        } catch (Throwable t) {
            Log.e(TAG, "could not configure WebSettings", t);
        }
        view.setBackgroundColor(BACKGROUND);
        view.setWebViewClient(new Client());
        view.setWebChromeClient(new Chrome());
        webView = view;
    }

    private void loadPage() {
        try {
            String cpu = System.getProperty("os.arch");
            String html = PageLoader.read(getAssets().open(PAGE_ASSET), cpu);
            webView.loadDataWithBaseURL(BASE_URL, html, "text/html", "UTF-8", null);
        } catch (Throwable t) {
            Log.e(TAG, "could not load " + PAGE_ASSET, t);
            showError("مش قادر أقرأ صفحة التطبيق (" + t.getClass().getSimpleName() + ")");
        }
    }

    // ---------------------------------------------------------------- errors

    private void showError(String detail) {
        try {
            float density = getResources().getDisplayMetrics().density;
            int pad = Math.round(24 * density);

            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER);
            box.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            box.setBackgroundColor(BACKGROUND);
            box.setPadding(pad, pad, pad, pad);

            TextView title = new TextView(this);
            title.setText("تعذّر فتح OpenShelf");
            title.setTextColor(Color.WHITE);
            title.setTextSize(21);
            title.setTypeface(Typeface.DEFAULT_BOLD);
            title.setGravity(Gravity.CENTER);

            TextView body = new TextView(this);
            body.setText("حصلت مشكلة أثناء تحميل الواجهة. جرّب تاني، ولو المشكلة فضلت اقفل التطبيق وافتحه."
                    + (detail == null ? "" : "\n\n" + detail));
            body.setTextColor(Color.rgb(170, 182, 204));
            body.setTextSize(15);
            body.setGravity(Gravity.CENTER);
            body.setPadding(0, Math.round(12 * density), 0, Math.round(20 * density));

            Button retry = new Button(this);
            retry.setText("إعادة المحاولة");
            retry.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) {
                    showPage();
                }
            });

            box.addView(title, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            box.addView(body, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            box.addView(retry, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

            errorView = box;
            setContentView(box);
        } catch (Throwable t) {
            // The last resort: never let the error screen itself be the crash.
            Log.e(TAG, "error screen failed", t);
            toast("تعذّر فتح OpenShelf");
        }
    }

    // ------------------------------------------------------------------ back

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (errorView != null || webView == null) {
            finish();
            return;
        }
        try {
            webView.evaluateJavascript(BACK_JS, new ValueCallback<String>() {
                @Override public void onReceiveValue(String value) {
                    // "none" / "error" mean the page has no back handler at all.
                    if ("\"none\"".equals(value) || "\"error\"".equals(value) || value == null) {
                        if (webView != null && webView.canGoBack()) webView.goBack();
                        else finish();
                    }
                }
            });
        } catch (Throwable t) {
            Log.e(TAG, "back failed", t);
            finish();
        }
    }

    // ------------------------------------------------------------- lifecycle

    @Override protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override protected void onDestroy() {
        if (webView != null) {
            try {
                webView.setWebChromeClient(null);
                webView.destroy();
            } catch (Throwable t) {
                Log.w(TAG, "webview destroy failed", t);
            }
            webView = null;
        }
        super.onDestroy();
    }

    // ----------------------------------------------------------- bridge work

    private boolean handleUrl(String url) {
        Bridge.Command command = Bridge.parse(url);
        switch (command.kind) {
            case EXIT:
                finish();
                return true;
            case DOWNLOADS:
                openDownloads();
                return true;
            case DOWNLOAD:
                startDownload(command);
                return true;
            case EXTERNAL:
                openExternal(command.url);
                return true;
            case IN_APP:
                return false;
            default:
                toast(command.reason);
                return true;
        }
    }

    private void startDownload(Bridge.Command command) {
        try {
            DownloadManager manager =
                    (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager == null) {
                toast("خدمة التنزيل مش متاحة على الجهاز");
                return;
            }
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(command.url));
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setTitle(command.fileName);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, command.fileName);
            manager.enqueue(request);
            toast("نزّل في مجلد التنزيلات: " + command.fileName);
        } catch (Throwable t) {
            Log.e(TAG, "download failed", t);
            toast("مش قادر أبدأ التنزيل");
        }
    }

    private void openDownloads() {
        try {
            Intent intent = new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS);
            if (intent.resolveActivity(getPackageManager()) != null) {
                startActivity(intent);
                return;
            }
        } catch (Throwable t) {
            Log.w(TAG, "no downloads UI", t);
        }
        toast("مفيش شاشة تنزيلات على الجهاز");
    }

    private void openExternal(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            if (intent.resolveActivity(getPackageManager()) != null) {
                startActivity(intent);
            } else {
                toast("مفيش تطبيق يقدر يفتح الرابط ده");
            }
        } catch (Throwable t) {
            Log.e(TAG, "open external failed", t);
            toast("مش قادر أفتح الرابط");
        }
    }

    private void toast(String message) {
        try {
            Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
        } catch (Throwable t) {
            Log.w(TAG, "toast failed: " + message, t);
        }
    }

    // ---------------------------------------------------------------- clients

    private final class Client extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request == null) return false;
            Uri uri = request.getUrl();
            return handleUrl(uri == null ? null : uri.toString());
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleUrl(url);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request == null || !request.isForMainFrame()) return;
            Log.e(TAG, "main frame error " + (error == null ? "" : error.getErrorCode()));
            showError("تعذّر تحميل الصفحة");
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
            if (failingUrl != null && failingUrl.startsWith(BASE_URL)) {
                Log.e(TAG, "main frame error " + errorCode);
                showError("تعذّر تحميل الصفحة");
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Returning true keeps the app alive: the WebView is gone, not us.
            Log.e(TAG, "renderer gone, didCrash=" + (detail != null && detail.didCrash()));
            try {
                view.setWebChromeClient(null);
                view.destroy();
            } catch (Throwable t) {
                Log.w(TAG, "destroy after renderer death failed", t);
            }
            if (webView == view) webView = null;
            showError("محرّك الصفحة قفل فجأة");
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {

        @Override
        public boolean onConsoleMessage(ConsoleMessage message) {
            if (message != null) {
                Log.d(TAG, "console " + message.message() + " @" + message.lineNumber());
            }
            return true;
        }

        @Override
        public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("OpenShelf")
                        .setMessage(message)
                        .setPositiveButton("موافق", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface dialog, int which) {
                                result.confirm();
                            }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override public void onCancel(DialogInterface dialog) {
                                result.cancel();
                            }
                        })
                        .show();
            } catch (Throwable t) {
                Log.e(TAG, "alert dialog failed", t);
                result.cancel();
            }
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("OpenShelf")
                        .setMessage(message)
                        .setPositiveButton("موافق", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface dialog, int which) {
                                result.confirm();
                            }
                        })
                        .setNegativeButton("إلغاء", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface dialog, int which) {
                                result.cancel();
                            }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override public void onCancel(DialogInterface dialog) {
                                result.cancel();
                            }
                        })
                        .show();
            } catch (Throwable t) {
                Log.e(TAG, "confirm dialog failed", t);
                result.cancel();
            }
            return true;
        }
    }
}

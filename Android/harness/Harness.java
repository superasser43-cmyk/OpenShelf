import app.openshelf.Bridge;
import app.openshelf.PageLoader;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;

/**
 * Off-device harness for the two pieces of the wrapper that carry real logic:
 * the page loader (what the WebView is handed) and the bridge router (what an
 * openshelf:// link is allowed to do).
 *
 * No Android classes are touched, so this runs on a plain JVM.
 */
public final class Harness {

    private static int failures = 0;

    public static void main(String[] args) throws Exception {
        Path assets = Path.of(args.length > 0 ? args[0] : "Android/assets");
        Path outDir = Path.of(args.length > 1 ? args[1] : "/tmp/harness");
        Files.createDirectories(outDir);

        // 1. Page load, exactly as MainActivity does it.
        String html;
        try (FileInputStream in = new FileInputStream(assets.resolve("index.html").toFile())) {
            html = PageLoader.read(in, "aarch64");
        }
        byte[] bytes = html.getBytes("UTF-8");
        Path loaded = outDir.resolve("page.html");
        try (OutputStream out = new FileOutputStream(loaded.toFile())) {
            out.write(bytes);
        }
        System.out.println("[page] chars=" + html.length() + " bytes=" + bytes.length);
        System.out.println("[page] placeholder left=" + html.contains("__CPU__"));
        System.out.println("[page] cpu shown=" + html.contains("aarch64"));
        System.out.println("[page] wrote " + loaded + " sha256=" + sha256(bytes));
        check("page keeps its HTML shell", html.startsWith("<!doctype html><html lang=\"ar\" dir=\"rtl\">"));
        check("page keeps the RTL direction", html.contains("dir=\"rtl\""));
        check("page keeps its CSP", html.contains("default-src 'none'"));
        check("__CPU__ was substituted", !html.contains("__CPU__"));
        check("page is a full page, not a stub", bytes.length > 2_000_000);

        // 2. Bridge routing.
        check("exit", Bridge.parse("openshelf://exit").kind == Bridge.Kind.EXIT);
        check("downloads", Bridge.parse("openshelf://downloads").kind == Bridge.Kind.DOWNLOADS);

        Bridge.Command ok = Bridge.parse(
                "openshelf://get/https://github.com/superasser43-cmyk/OpenShelf/releases/download/v1.1.2/OpenShelf-Android-1.1.2.apk");
        check("github release download allowed", ok.kind == Bridge.Kind.DOWNLOAD);
        check("download url kept", "https://github.com/superasser43-cmyk/OpenShelf/releases/download/v1.1.2/OpenShelf-Android-1.1.2.apk".equals(ok.url));
        check("download file name", "OpenShelf-OpenShelf-Android-1.1.2.apk".equals(ok.fileName));

        check("foreign host blocked",
                Bridge.parse("openshelf://get/https://evil.example/x.apk").kind == Bridge.Kind.BLOCKED);
        check("plain http download blocked",
                Bridge.parse("openshelf://get/http://github.com/a/b.apk").kind == Bridge.Kind.BLOCKED);
        check("javascript in bridge blocked",
                Bridge.parse("openshelf://get/javascript:alert(1)").kind == Bridge.Kind.BLOCKED);
        check("userinfo blocked",
                Bridge.parse("openshelf://get/https://user:pw@github.com/a/b.apk").kind == Bridge.Kind.BLOCKED);
        check("unknown bridge command blocked",
                Bridge.parse("openshelf://root").kind == Bridge.Kind.BLOCKED);
        check("intent url blocked",
                Bridge.parse("intent://scan/#Intent;scheme=zxing;end").kind == Bridge.Kind.BLOCKED);
        check("javascript url blocked",
                Bridge.parse("javascript:alert(document.cookie)").kind == Bridge.Kind.BLOCKED);
        check("file url blocked", Bridge.parse("file:///etc/passwd").kind == Bridge.Kind.BLOCKED);
        check("content url blocked", Bridge.parse("content://media/x").kind == Bridge.Kind.BLOCKED);
        check("null blocked", Bridge.parse(null).kind == Bridge.Kind.BLOCKED);
        check("empty blocked", Bridge.parse("   ").kind == Bridge.Kind.BLOCKED);

        check("own base stays in app", Bridge.parse("https://openshelf.invalid/").kind == Bridge.Kind.IN_APP);
        check("github web opens outside", Bridge.parse("https://github.com/foo/bar").kind == Bridge.Kind.EXTERNAL);
        check("http web opens outside", Bridge.parse("http://example.com").kind == Bridge.Kind.EXTERNAL);

        Bridge.Command odd = Bridge.parse("openshelf://get/https://github.com/a/../../%2e%2e/evil%00.apk");
        check("odd name is sanitised", odd.fileName.matches("OpenShelf-[A-Za-z0-9._-]+"));
        Bridge.Command empty = Bridge.parse("openshelf://get/https://github.com/a/");
        check("empty name falls back", "OpenShelf-download".equals(empty.fileName));

        System.out.println(failures == 0 ? "ALL CHECKS PASSED" : failures + " CHECK(S) FAILED");
        if (failures != 0) System.exit(1);
    }

    private static void check(String name, boolean ok) {
        System.out.println((ok ? "  ok   " : "  FAIL ") + name);
        if (!ok) failures++;
    }

    private static String sha256(byte[] data) throws Exception {
        StringBuilder sb = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) sb.append(String.format("%02x", b));
        return sb.toString();
    }
}

package app.openshelf;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

/**
 * Decides what an openshelf:// link (or a plain web link) should do.
 *
 * Kept free of Android classes on purpose: the rules are the security-sensitive
 * part of the wrapper, so they are testable on a plain JVM.
 */
public final class Bridge {

    public enum Kind { EXIT, DOWNLOADS, DOWNLOAD, EXTERNAL, IN_APP, BLOCKED }

    public static final class Command {
        public final Kind kind;
        /** Target for DOWNLOAD and EXTERNAL. */
        public final String url;
        /** Suggested name for DOWNLOAD. */
        public final String fileName;
        /** Arabic message for BLOCKED. */
        public final String reason;

        Command(Kind kind, String url, String fileName, String reason) {
            this.kind = kind;
            this.url = url;
            this.fileName = fileName;
            this.reason = reason;
        }

        @Override public String toString() {
            return kind + (url == null ? "" : " " + url) + (fileName == null ? "" : " [" + fileName + "]")
                    + (reason == null ? "" : " (" + reason + ")");
        }
    }

    static final String EXIT = "openshelf://exit";
    static final String DOWNLOADS = "openshelf://downloads";
    static final String GET = "openshelf://get/";
    static final String BASE = "https://openshelf.invalid/";
    private static final String PREFIX = "openshelf:";
    private static final int MAX_NAME = 100;

    private Bridge() {}

    public static Command parse(String url) {
        if (url == null) return blocked("الرابط مش موجود");
        String u = url.trim();
        if (u.isEmpty()) return blocked("الرابط مش موجود");

        if (u.startsWith(EXIT)) return new Command(Kind.EXIT, null, null, null);
        if (u.startsWith(DOWNLOADS)) return new Command(Kind.DOWNLOADS, null, null, null);
        if (u.startsWith(GET)) return download(u.substring(GET.length()));
        if (u.startsWith(PREFIX)) return blocked("أمر مش معروف");

        if (u.startsWith(BASE)) return new Command(Kind.IN_APP, u, null, null);

        String scheme = schemeOf(u);
        if ("https".equals(scheme) || "http".equals(scheme)) {
            return new Command(Kind.EXTERNAL, u, null, null);
        }
        return blocked("نوع الرابط ده مش مدعوم");
    }

    private static Command download(String raw) {
        URI uri;
        try {
            uri = new URI(raw.trim());
        } catch (URISyntaxException e) {
            return blocked("رابط التنزيل مش سليم");
        }
        if (uri.getScheme() == null || !"https".equalsIgnoreCase(uri.getScheme())) {
            return blocked("التنزيل مسموح من https بس");
        }
        if (uri.getUserInfo() != null) return blocked("رابط التنزيل مش سليم");
        if (!allowedHost(uri.getHost())) return blocked("التنزيل من GitHub بس");
        return new Command(Kind.DOWNLOAD, uri.toString(), fileName(uri.getPath()), null);
    }

    static boolean allowedHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.US);
        return h.equals("github.com")
                || h.equals("raw.githubusercontent.com")
                || h.endsWith(".githubusercontent.com");
    }

    /** Mirrors the original naming: "OpenShelf-" + the last path segment, unsafe bytes replaced. */
    static String fileName(String path) {
        String last = "";
        if (path != null) {
            int slash = path.lastIndexOf('/');
            last = slash >= 0 ? path.substring(slash + 1) : path;
        }
        last = last.replaceAll("[^A-Za-z0-9._-]", "_");
        if (last.isEmpty() || last.equals(".") || last.equals("..")) last = "download";
        if (last.length() > MAX_NAME) last = last.substring(last.length() - MAX_NAME);
        return "OpenShelf-" + last;
    }

    private static String schemeOf(String url) {
        int colon = url.indexOf(':');
        if (colon <= 0) return null;
        for (int i = 0; i < colon; i++) {
            char c = url.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')
                    || (i > 0 && ((c >= '0' && c <= '9') || c == '+' || c == '.' || c == '-'));
            if (!ok) return null;
        }
        return url.substring(0, colon).toLowerCase(Locale.US);
    }

    private static Command blocked(String reason) {
        return new Command(Kind.BLOCKED, null, null, reason);
    }
}

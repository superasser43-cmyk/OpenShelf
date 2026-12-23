package app.openshelf;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.Charset;

/**
 * Reads the bundled page and fills in the placeholder the UI shows as the
 * device CPU. Plain Java, so it can be exercised off-device.
 */
public final class PageLoader {

    private static final Charset UTF8 = Charset.forName("UTF-8");
    private static final String CPU_PLACEHOLDER = "__CPU__";

    private PageLoader() {}

    public static String read(InputStream in, String cpu) throws IOException {
        if (in == null) throw new IOException("page stream is null");
        ByteArrayOutputStream out = new ByteArrayOutputStream(1 << 21);
        byte[] buffer = new byte[1 << 16];
        int n;
        while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
        String html = new String(out.toByteArray(), UTF8);
        if (html.isEmpty()) throw new IOException("page is empty");
        return html.replace(CPU_PLACEHOLDER, cpu == null ? "" : cpu);
    }
}

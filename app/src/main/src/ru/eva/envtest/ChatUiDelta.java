package ru.eva.envtest;

import android.content.res.AssetManager;
import android.system.Os;
import java.io.*;

/** Optional update for configured runtimes. Only the named chat runtime files may be replaced. */
final class ChatUiDelta {
    private static final String[] FILES = {
        "index.html", "app.js", "style.css", "ui-icons.js", "question-options.js", "portrait.js",
        "dot.js", "dot-chat.js", "dot-chat.css", "server.js", "turn-router.js", "town-chat.js"
    };

    // First source, target, then any additional compatible source versions (one per line).
    static boolean accepts(BufferedReader versions, String installed, String target) throws IOException {
        String first = versions.readLine();
        if (first == null || installed == null || installed.isEmpty() || !target.equals(versions.readLine()))
            return false;
        if (installed.equals(first)) return true;
        String next;
        while ((next = versions.readLine()) != null) if (installed.equals(next)) return true;
        return false;
    }

    static boolean install(AssetManager assets, File root, File marker, String target) throws Exception {
        if (!marker.isFile()) return false;
        try (BufferedReader versions = new BufferedReader(new InputStreamReader(
                    assets.open("chat-ui-update/versions"), "US-ASCII"));
             BufferedReader previous = new BufferedReader(new FileReader(marker))) {
            if (!accepts(versions, previous.readLine(), target)) return false;
        } catch (FileNotFoundException absent) { return false; }
        File dir = new File(root, "root/codex-mobile");
        if (!dir.isDirectory()) return false;
        File[] staged = new File[FILES.length];
        try {
            // Validate and write the entire set before replacing any active file.
            byte[] buffer = new byte[32768];
            for (int i = 0; i < FILES.length; i++) {
                File tmp = staged[i] = File.createTempFile("ui-", ".tmp", dir);
                try (InputStream in = assets.open("chat-ui-update/" + FILES[i]);
                     FileOutputStream out = new FileOutputStream(tmp)) {
                    int n;
                    while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
                    out.getFD().sync();
                } catch (FileNotFoundException missing) { return false; }
                if (tmp.length() == 0) return false;
            }
            for (int i = 0; i < FILES.length; i++)
                Os.rename(staged[i].getAbsolutePath(), new File(dir, FILES[i]).getAbsolutePath());
            return true;
        } finally {
            for (File tmp : staged) if (tmp != null) tmp.delete();
        }
    }
}

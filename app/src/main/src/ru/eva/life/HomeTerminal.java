package ru.eva.life;

import android.content.Context;
import android.util.Base64;
import org.json.JSONObject;
import ru.eva.envtest.CodexService;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.concurrent.*;

/** One local PTY owned by this Home WebView. No socket or external intent. */
final class HomeTerminal {
    private final Context context;
    private final ExecutorService input = Executors.newSingleThreadExecutor();
    private final ArrayBlockingQueue<byte[]> output = new ArrayBlockingQueue<>(32);
    private volatile Process process;
    private volatile boolean closed;
    HomeTerminal(Context context) { this.context = context; }

    private void queue(Runnable job) {
        if (!closed) try { input.execute(job); } catch (RejectedExecutionException ignored) { }
    }
    void start() {
        queue(() -> {
            if (closed || process != null && process.isAlive()) return;
            try {
                File root = new File(context.getFilesDir(), "rootfs");
                if (!new File(root, ".eva-base-version").isFile())
                    throw new IOException("Сначала открой чат Евы для подготовки Linux.");
                StringBuilder script = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(context.getAssets().open("home-terminal.py"), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = r.readLine()) != null) script.append(line).append('\n');
                }
                Process p = CodexService.linuxCommand(context, "/usr/bin/python3", "-u", "-c", script.toString()).redirectErrorStream(true).start();
                synchronized(this) {
                    if (closed) { p.destroy(); return; }
                    process = p;
                }
                Thread reader = new Thread(() -> readProcess(p), "EvaHomeTerminal");
                reader.setDaemon(true);
                reader.start();
            } catch (IOException e) { notice(e.getMessage()); }
        });
    }
    private void notice(String message) {
        output.offer(("\r\n" + message + "\r\n").getBytes(StandardCharsets.UTF_8));
    }
    private void readProcess(Process p) {
        try (InputStream stream = p.getInputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while (!closed && (n=stream.read(buf)) != -1) {
                byte[] chunk = Arrays.copyOf(buf,n);
                while (!closed && !output.offer(chunk,250,TimeUnit.MILLISECONDS)) { }
            }
        } catch (IOException | InterruptedException ignored) { }
        finally { if (!closed) notice("Сеанс завершён. Коснись терминала для запуска."); }
    }
    void write(String data) {
        if (data == null || data.length() > 32768) return;
        String bytes = Base64.encodeToString(data.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        send("{\"data\":" + JSONObject.quote(bytes) + "}");
    }
    void resize(int cols, int rows) {
        if (cols >= 2 && cols <= 512 && rows >= 1 && rows <= 256)
            send("{\"cols\":" + cols + ",\"rows\":" + rows + "}");
    }
    private void send(String line) {
        queue(() -> {
            Process p = process;
            if (closed || p == null || !p.isAlive()) return;
            try {
                OutputStream s=p.getOutputStream();
                s.write((line+"\n").getBytes(StandardCharsets.UTF_8));
                s.flush();
            } catch (IOException e) { notice("Соединение с оболочкой закрыто."); }
        });
    }
    String read() {
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        byte[] chunk;
        while (data.size()<32768 && (chunk=output.poll())!=null) data.write(chunk,0,chunk.length);
        return Base64.encodeToString(data.toByteArray(),Base64.NO_WRAP);
    }
    synchronized void close() {
        closed=true;
        input.shutdownNow();
        if (process!=null) {
            try { process.getOutputStream().close(); } catch(IOException ignored) { }
            process.destroy();
        }
        output.clear();
    }
}

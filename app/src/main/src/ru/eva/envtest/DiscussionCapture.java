package ru.eva.envtest;

import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.lang.ref.WeakReference;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BiConsumer;
import org.json.JSONObject;

/** One explicit "Discuss screen" action. The Activity invalidates it on pause or view replacement. */
final class DiscussionCapture {
    private static final ExecutorService io=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private Job active;

    void start(WebView owner,Window window){
        if(active!=null||owner==null||!owner.isAttachedToWindow())return;
        active=new Job(owner,window);
        active.start();
    }

    void cancel(){
        if(active!=null)active.close(null);
    }

    // A provider that never replies must not retain an Activity after the timeout.
    private static BiConsumer<String,String> listener(Job job){
        WeakReference<Job> pending=new WeakReference<>(job);
        return (image,error)->{
            Job found=pending.get();
            if(found!=null)found.received(image,error);
        };
    }

    private final class Job {
        final WebView owner;
        final Window window;
        final float alpha;
        private boolean restored;
        private volatile boolean closed;
        private final Runnable request=this::request;
        private final Runnable timeout=()->close(restored?"Не удалось сохранить снимок":"Android не ответил на запрос снимка");

        Job(WebView owner,Window window){
            this.owner=owner;this.window=window;alpha=window.getAttributes().alpha;
        }

        void start(){
            setAlpha(0f);
            main.postDelayed(request,250);
            main.postDelayed(timeout,4000);
        }

        private void setAlpha(float value){
            WindowManager.LayoutParams layout=window.getAttributes();
            layout.alpha=value;
            window.setAttributes(layout);
        }

        private void restore(){
            if(restored)return;
            restored=true;
            setAlpha(alpha);
        }

        private void close(String error){
            if(closed)return;
            closed=true;
            main.removeCallbacks(request);
            main.removeCallbacks(timeout);
            restore();
            active=null;
            if(error!=null)Toast.makeText(owner.getContext(),error,Toast.LENGTH_LONG).show();
        }

        private void request(){
            if(closed)return;
            try{EvaAccessibility.screenshot(owner.getContext(),listener(this));}
            catch(Exception e){close(e.getMessage()==null?"Снимок недоступен":e.getMessage());}
        }

        private void received(String image,String error){
            main.post(()->{
                if(closed||restored)return;
                if(error!=null||image==null||image.isEmpty()){
                    close(error!=null?error:"Android вернул пустой снимок");
                    return;
                }
                restore();
                main.removeCallbacks(timeout);
                main.postDelayed(timeout,15000);
                io.execute(()->save(image));
            });
        }

        private void save(String image){
            if(closed)return;
            File file=null;
            try{
                File dir=new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),"Codex");
                if(!dir.isDirectory()&&!dir.mkdirs()&&!dir.isDirectory())throw new IOException();
                file=File.createTempFile("screen-",".jpg",dir);
                try(FileOutputStream dst=new FileOutputStream(file)){dst.write(Base64.decode(image,Base64.DEFAULT));}
                File saved=file;
                main.post(()->{
                    if(closed||!owner.isAttachedToWindow()){
                        close(null);
                        io.execute(()->remove(saved));
                        return;
                    }
                    close(null);
                    String path="/sdcard/Documents/Codex/"+saved.getName();
                    owner.evaluateJavascript("window.evaDiscussScreen?.("+JSONObject.quote(path)+")",null);
                });
            }catch(IOException|RuntimeException failure){
                if(file!=null)remove(file);
                main.post(()->close("Не удалось сохранить снимок"));
            }
        }

        private void remove(File file){
            if(!file.delete())android.util.Log.w("EvaFiles","Could not remove cancelled screenshot");
        }
    }
}

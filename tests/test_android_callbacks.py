"""Run real Android callback owners with a deterministic fake looper and synthetic provider data.

No Android service, shared storage, or device is used. All Java output lives in a temporary directory.
"""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app/src/main/src/ru/eva/envtest"
JDK = Path(os.environ["JAVA_HOME"], "bin") if os.environ.get("JAVA_HOME") else None

# Small substitutes for the Android APIs used by each callback owner.
STUBS = {
    "android.os.Looper": "public class Looper {public static Looper getMainLooper(){return new Looper();}}",
    "android.os.Handler": """
        import java.util.*;
        public class Handler {
            public Handler(Looper looper){}
            private static final Map<Runnable,Long> tasks=new LinkedHashMap<>();
            private static long now;
            public void post(Runnable action){postDelayed(action,0);}
            public void postDelayed(Runnable action,long ms){synchronized(tasks){tasks.put(action,now+ms);}}
            public void removeCallbacks(Runnable action){synchronized(tasks){tasks.remove(action);}}
            public static void advance(long ms){
                synchronized(tasks){now+=ms;}
                for(;;){
                    Runnable next=null;
                    synchronized(tasks){
                        for(var entry:tasks.entrySet())if(entry.getValue()<=now){next=entry.getKey();break;}
                        if(next==null)return;
                        tasks.remove(next);
                    }
                    next.run();
                }
            }
        }""",
    "android.os.CancellationSignal": """
        public class CancellationSignal {
            public volatile boolean cancelled;
            public void cancel(){cancelled=true;}
            public void throwIfCanceled(){if(cancelled)throw new IllegalStateException();}
        }""",
    "android.os.Environment": """
        public class Environment {
            public static String DIRECTORY_DOCUMENTS="Documents";
            public static java.io.File getExternalStoragePublicDirectory(String name){return new java.io.File(name);}
        }""",
    "android.view.WindowManager": """
        public class WindowManager {public static class LayoutParams {public float alpha=.65f;}}""",
    "android.view.Window": """
        public class Window {
            private final WindowManager.LayoutParams layout=new WindowManager.LayoutParams();
            public WindowManager.LayoutParams getAttributes(){return layout;}
            public void setAttributes(WindowManager.LayoutParams layout){}
        }""",
    "android.webkit.WebView": """
        public class WebView {
            public boolean attached=true;
            public String script="";
            public int deliveries,checks;
            public Object getContext(){return this;}
            public boolean isAttachedToWindow(){checks++;return attached;}
            public void evaluateJavascript(String script,Object callback){this.script=script;deliveries++;}
        }""",
    "android.util.Base64": """
        public class Base64 {
            public static final int DEFAULT=0;
            public static byte[] decode(String text,int flags){return java.util.Base64.getDecoder().decode(text);}
        }""",
    "android.util.Log": "public class Log {public static void w(String tag,String message){throw new AssertionError(message);}}",
    "android.widget.Toast": """
        public class Toast {
            public static final int LENGTH_LONG=1;
            public static int errors;
            public static Toast makeText(Object owner,String message,int duration){return new Toast();}
            public void show(){errors++;}
        }""",
    "ru.eva.envtest.EvaAccessibility": """
        import java.util.function.BiConsumer;
        class EvaAccessibility {
            static BiConsumer<String,String> reply;
            static int calls;
            static void screenshot(Object context,BiConsumer<String,String> result){calls++;reply=result;}
        }""",
    "android.provider.ContactsContract": """
        public class ContactsContract {public static class CommonDataKinds {public static class Phone {
            public static String CONTENT_URI="test",DISPLAY_NAME="label",NUMBER="number";
        }}}""",
    "android.database.Cursor": """
        public class Cursor implements AutoCloseable {
            private final String[][] rows={{"ТЕСТ Первый","000"},{"Второй","001"}};
            int index=-1;
            public boolean moveToNext(){return ++index<rows.length;}
            public String getString(int n){return rows[index][n];}
            public void close(){}
        }""",
    "android.content.ContentResolver": """
        import android.os.CancellationSignal;
        public class ContentResolver {
            public boolean block;
            public volatile CancellationSignal opened;
            public android.database.Cursor query(String uri,String[] columns,Object a,Object b,Object c,CancellationSignal signal){
                if(Thread.currentThread().getName().equals("main"))throw new AssertionError("query on UI thread");
                opened=signal;
                while(block&&!signal.cancelled)java.util.concurrent.locks.LockSupport.parkNanos(1_000_000L);
                return new android.database.Cursor();
            }
        }""",
    "org.json.JSONArray": """
        public class JSONArray extends java.util.ArrayList<JSONObject> {
            public void put(JSONObject item){add(item);}
        }""",
    "org.json.JSONObject": """
        public class JSONObject {
            public static String quote(String text){return text;}
            public String label;
            public JSONObject put(String key,String value){if(key.equals("name"))label=value;return this;}
        }""",
}

HARNESS = """
    package ru.eva.envtest;
    import android.content.ContentResolver;
    import android.os.Handler;
    import android.view.Window;
    import android.webkit.WebView;
    import android.widget.Toast;
    import java.io.File;
    import java.util.function.BooleanSupplier;

    public class CallbackHarness {
        static void check(boolean value,String what){if(!value)throw new AssertionError(what);}
        static void waitFor(BooleanSupplier done)throws Exception{
            long until=System.nanoTime()+4_000_000_000L;
            while(!done.getAsBoolean()){
                if(System.nanoTime()>until)throw new AssertionError("callback timeout");
                Thread.sleep(3);
                Handler.advance(0);
            }
        }
        static int fileCount(){
            File[] files=new File("Documents/Codex").listFiles();
            return files==null?0:files.length;
        }
        static void captures()throws Exception{
            Window window=new Window();
            WebView web=new WebView();
            DiscussionCapture capture=new DiscussionCapture();
            capture.start(web,window);
            check(window.getAttributes().alpha==0,"overlay visible in capture");
            capture.cancel();
            Handler.advance(5000);
            check(EvaAccessibility.calls==0&&window.getAttributes().alpha==.65f,"cancel before capture");
            capture.start(web,window);
            capture.start(web,window);
            Handler.advance(250);
            var late=EvaAccessibility.reply;
            Handler.advance(3750);
            check(EvaAccessibility.calls==1&&Toast.errors==1&&window.getAttributes().alpha==.65f,"timeout");
            capture.start(web,window);
            late.accept("YWJj",null);
            Handler.advance(0);
            check(window.getAttributes().alpha==0&&web.deliveries==0,"old callback restored new session");
            Handler.advance(250);
            EvaAccessibility.reply.accept(null,"synthetic provider failure");
            Handler.advance(0);
            check(Toast.errors==2&&window.getAttributes().alpha==.65f,"provider error");
            capture.start(web,window);
            Handler.advance(250);
            EvaAccessibility.reply.accept("invalid$",null);
            waitFor(()->Toast.errors==3);
            check(fileCount()==0&&web.deliveries==0,"broken screenshot leaked to storage");
            capture.start(web,window);
            Handler.advance(250);
            EvaAccessibility.reply.accept("YWJj",null);
            web.attached=false;
            int checks=web.checks;
            waitFor(()->web.checks>checks);
            waitFor(()->fileCount()==0);
            web.attached=true;
            Handler.advance(20000);
            capture.start(web,window);
            Handler.advance(250);
            EvaAccessibility.reply.accept("YWJj",null);
            EvaAccessibility.reply.accept("YWJj",null);
            Handler.advance(0);
            check(window.getAttributes().alpha==.65f,"did not restore before IO completed");
            waitFor(()->web.deliveries>0);
            check(web.script.contains("evaDiscussScreen")&&web.deliveries==1&&fileCount()==1,"double delivery");
        }
        static void contacts()throws Exception{
            PhoneContacts lookup=new PhoneContacts();
            ContentResolver stalled=new ContentResolver(),fresh=new ContentResolver();
            stalled.block=true;
            lookup.search(stalled,"Тест",30,(rows,error)->{throw new AssertionError("late contact result");});
            waitFor(()->stalled.opened!=null);
            lookup.cancel();
            final int[] replies={0};
            lookup.search(fresh,"тест",100,(rows,error)->{
                check(error==null&&rows.size()==1&&rows.get(0).label.equals("ТЕСТ Первый"),"wrong match");
                replies[0]++;
            });
            waitFor(()->replies[0]==1);
            check(stalled.opened.cancelled,"provider did not receive cancellation");
            lookup.search(stalled,"Тест",30,(rows,error)->{
                check(rows==null&&PhoneRequest.EXPIRED.equals(error),"late data after timeout");
                replies[0]++;
            });
            Handler.advance(30);
            check(replies[0]==2,"missing terminal response");
        }
        public static void main(String[] args)throws Exception{
            int code=1;
            try{captures();contacts();code=0;}
            catch(Throwable error){error.printStackTrace();}
            finally{System.exit(code);}
        }
    }
"""


MATERIAL_STUBS = {
    "android.content.Context": """
        import android.net.Uri;
        public class Context {
            public static final ContentResolver resolver=new ContentResolver();
            public static final SharedPreferences store=new SharedPreferences();
            public SharedPreferences getSharedPreferences(String name,int flags){return store;}
            public String getPackageName(){return "sample";}
            public int checkUriPermission(Uri uri,int pid,int uid,int flags){return uri.allowed?0:-1;}
            public Context getApplicationContext(){return this;}
            public ContentResolver getContentResolver(){return resolver;}
        }""",
    "android.content.SharedPreferences": """
        import java.util.*;
        public class SharedPreferences {
            public final Map<String,String> values=new java.util.concurrent.ConcurrentHashMap<>();
            public boolean fail;
            public int commits;
            public boolean contains(String id){return values.containsKey(id);}
            public Map<String,String> getAll(){return new HashMap<>(values);}
            public Editor edit(){return new Editor();}
            public class Editor {
                private final Map<String,String> writes=new HashMap<>();
                public Editor putString(String k,String v){writes.put(k,v);return this;}
                public Editor remove(String k){writes.put(k,null);return this;}
                public boolean commit(){
                    boolean entry=writes.keySet().stream().anyMatch(k->!k.startsWith("copy:"));
                    if(entry)commits++;
                    apply();return !entry||!fail;
                }
                public void apply(){
                    writes.forEach((k,v)->{if(v==null)values.remove(k);else values.put(k,v);});
                }
            }
        }""",
    "android.content.Intent": """
        import java.util.*;
        import android.net.Uri;
        public class Intent {
            public static final String ACTION_PROCESS_TEXT="PROCESS_TEXT",ACTION_SEND_MULTIPLE="SEND_MULTIPLE",
                ACTION_SEND="SEND",EXTRA_PROCESS_TEXT="selected",EXTRA_TEXT="caption",EXTRA_STREAM="stream";
            public static final int FLAG_ACTIVITY_CLEAR_TOP=1,FLAG_ACTIVITY_SINGLE_TOP=2,FLAG_GRANT_READ_URI_PERMISSION=4;
            public String action=ACTION_SEND,text;
            public final List<Uri> uris=new ArrayList<>();
            public ClipData clip;
            public Intent(){}
            public Intent(Context context,Class<?> cls){}
            public Intent addFlags(int flags){return this;}
            public String getAction(){return action;}
            public String getCharSequenceExtra(String key){return text;}
            public ClipData getClipData(){return clip;}
            public List<?> getParcelableArrayListExtra(String key){return uris;}
            public Uri getParcelableExtra(String key){return uris.isEmpty()?null:uris.get(0);}
        }""",
    "android.content.ClipData": """
        import android.net.Uri;
        public class ClipData {
            private final Uri[] entries;
            public ClipData(Uri... values){entries=values;}
            public int getItemCount(){return entries.length;}
            public Item getItemAt(int i){return new Item(entries[i]);}
            public static class Item {
                private final Uri uri;
                public Item(Uri value){uri=value;}
                public Uri getUri(){return uri;}
                public String getText(){return null;}
            }
        }""",
    "android.content.pm.PackageManager": "public class PackageManager {public static int PERMISSION_GRANTED=0;}",
    "android.content.ActivityNotFoundException": "public class ActivityNotFoundException extends RuntimeException {}",
    "android.os.Process": "public class Process {public static int myPid(){return 1;} public static int myUid(){return 1;}}",
    "android.os.Bundle": """
        public class Bundle extends java.util.HashMap<String,String> {
            public void putString(String k,String v){put(k,v);}
            public String getString(String k){return get(k);}
        }""",
    "android.app.Activity": """
        import android.content.*; import android.os.Bundle;
        public class Activity extends Context {
            public final Intent incoming=new Intent();
            public Object retained;
            public boolean finishing,destroyed;
            public int opened;
            public Intent getIntent(){return incoming;}
            public void startActivity(Intent i){opened++;}
            public boolean isFinishing(){return finishing;}
            public boolean isDestroyed(){return destroyed;}
            public void finish(){finishing=true;}
            public Object getLastNonConfigurationInstance(){return retained;}
            public Object onRetainNonConfigurationInstance(){return null;}
            public void setContentView(Object v){}
            public void onCreate(Bundle b){}
            public void onBackPressed(){}
            protected void onResume(){}
            protected void onPause(){}
            protected void onSaveInstanceState(Bundle b){}
            protected void onDestroy(){destroyed=true;}
        }""",
    "android.app.AlertDialog": """
        public class AlertDialog {
            public interface Click {void call(Object dialog,int code);}
            public interface Cancel {void call(Object dialog);}
            public static Click confirm;
            public static String text;
            public static int shown;
            public void show(){shown++;}
            public void dismiss(){}
            public static class Builder {
                public Builder(Object owner){}
                public Builder setTitle(String text){return this;}
                public Builder setMessage(String message){text=message;return this;}
                public Builder setNegativeButton(String text,Click c){return this;}
                public Builder setOnCancelListener(Cancel c){return this;}
                public Builder setPositiveButton(String text,Click c){confirm=c;return this;}
                public AlertDialog create(){return new AlertDialog();}
            }
        }""",
    "android.net.Uri": """
        public class Uri {
            public boolean allowed=true;
            public final String scheme;
            public Uri(){scheme="content";}
            public Uri(String value){scheme=value;}
            public String getScheme(){return scheme;}
            public String getAuthority(){return "provider";}
            public String toString(){return scheme+"://provider/sample";}
        }""",
    "android.content.res.AssetFileDescriptor": """
        import java.io.*;
        public class AssetFileDescriptor implements AutoCloseable {
            public InputStream createInputStream(){return new ByteArrayInputStream(new byte[]{1,2,3});}
            public void close(){}
        }""",
    "android.provider.OpenableColumns": "public class OpenableColumns {public static String DISPLAY_NAME=\"label\",SIZE=\"size\";}",
    "android.database.Cursor": """
        public class Cursor implements AutoCloseable {
            public boolean moveToFirst(){return true;}
            public int getColumnIndex(String name){return "label".equals(name)?0:1;}
            public String getString(int n){return "без расширения";}
            public boolean isNull(int n){return false;}
            public long getLong(int n){return 3;}
            public void close(){}
        }""",
    "android.content.ContentResolver": """
        import android.os.CancellationSignal;
        import android.net.Uri;
        import android.content.res.AssetFileDescriptor;
        public class ContentResolver {
            public volatile boolean block;
            public volatile int opens;
            public volatile CancellationSignal opened;
            public android.database.Cursor query(Uri uri,String[] columns,Object a,Object b,Object c,CancellationSignal signal){
                if(Thread.currentThread().getName().equals("main"))throw new AssertionError("query on UI thread");
                return new android.database.Cursor();
            }
            public String getType(Uri uri){return "image/jpeg";}
            public AssetFileDescriptor openAssetFileDescriptor(Uri uri,String mode,CancellationSignal signal){
                opens++;
                opened=signal;
                while(block&&!signal.cancelled)java.util.concurrent.locks.LockSupport.parkNanos(1_000_000L);
                signal.throwIfCanceled();
                return new AssetFileDescriptor();
            }
        }""",
    "ru.eva.envtest.MainActivity": "public class MainActivity {}",
    "ru.eva.envtest.ShellStatus": """
        class ShellStatus {
            public interface Click {void call(Object v);}
            public ShellStatus(Object owner,String title,String msg,boolean progress){}
            public void action(String name,Click click){}
            public void update(String value){}
        }""",
    "org.json.JSONException": "public class JSONException extends Exception {}",
    "org.json.JSONArray": """
        public class JSONArray extends java.util.ArrayList<JSONObject> {
            public JSONArray(){}
            public JSONArray(java.util.List<JSONObject> items){addAll(items);}
            public void put(JSONObject item){add(item);}
        }""",
    "org.json.JSONObject": """
        public class JSONObject {
            private final java.util.Map<String,Object> fields=new java.util.LinkedHashMap<>();
            public JSONObject(){}
            public JSONObject(String raw)throws JSONException{}
            public JSONObject put(String key,Object value){fields.put(key,value);return this;}
            public String toString(){return fields.toString();}
            public String optString(String k){return "";}
            public long optLong(String k){return 0;}
            public JSONArray optJSONArray(String k){return null;}
        }""",
}

TRANSFER_HARNESS = """
    package ru.eva.envtest;
    import android.app.AlertDialog;
    import android.content.*;
    import android.net.Uri;
    import android.os.Handler;
    import android.os.Bundle;
    import java.io.File;
    import java.util.function.BooleanSupplier;
    import static android.content.Context.*;

    public class TransferHarness {
        static void check(boolean value,String what){if(!value)throw new AssertionError(what);}
        static void waitFor(BooleanSupplier done)throws Exception{
            long until=System.nanoTime()+4_000_000_000L;
            while(!done.getAsBoolean()){
                if(System.nanoTime()>until)throw new AssertionError("callback timeout");
                Thread.sleep(3);
                Handler.advance(0);
            }
        }
        static int fileCount(){
            File[] files=new File("Documents/Codex").listFiles();
            return files==null?0:files.length;
        }
        static void transfer()throws Exception{
            ReceiveMaterial first=new ReceiveMaterial();
            Uri a=new Uri(),b=new Uri();
            first.incoming.action=Intent.ACTION_SEND_MULTIPLE;
            first.incoming.uris.add(a);
            first.incoming.uris.add(a);
            first.incoming.clip=new ClipData(a,b);
            first.incoming.text="synthetic";
            first.onCreate(null);first.onResume();
            check(AlertDialog.text.contains("2")&&resolver.opens==0,"read before confirmation or duplicate stream");
            resolver.block=true;
            AlertDialog.confirm.call(null,0);
            AlertDialog.confirm.call(null,0);
            waitFor(()->resolver.opened!=null);
            ReceiveMaterial.recover(first);
            check(fileCount()==1,"recovery interrupted a live transfer");
            Bundle state=new Bundle();
            first.onPause();
            first.onSaveInstanceState(state);
            ReceiveMaterial rotated=new ReceiveMaterial();
            rotated.retained=first.onRetainNonConfigurationInstance();
            first.onDestroy();
            rotated.onCreate(state);rotated.onResume();
            check(AlertDialog.shown==1,"confirmation repeated after rotation");
            rotated.onPause();rotated.onSaveInstanceState(state);rotated.onDestroy();
            ReceiveMaterial backgrounded=new ReceiveMaterial();
            backgrounded.onCreate(state);backgrounded.onResume();
            check(AlertDialog.shown==1,"confirmation repeated after background Activity recreation");
            resolver.block=false;
            waitFor(()->backgrounded.finishing);
            check(first.opened==0&&rotated.opened==0&&backgrounded.opened==1,"wrong activity received result");
            check(resolver.opens==2&&store.commits==1&&fileCount()==2,"duplicate copy or commit");
            String item=store.values.values().iterator().next();
            check(item.contains("без расширения.jpg")&&item.contains("synthetic"),"photo type lost");
            String pending="01234567-1234-1234-1234-123456789abc";
            File partial=new File("Documents/Codex/eva-"+pending+"-0-partial");
            check(partial.createNewFile(),"new partial");
            String committed=store.values.keySet().iterator().next();
            store.values.put("copy:"+pending,partial.getName()+"\\n../other");
            store.values.put("copy:"+committed,"eva-"+committed+"-0-без расширения.jpg");
            ReceiveMaterial.recover(first);
            check(!partial.exists()&&fileCount()==2&&store.values.size()==1,"interrupted import cleanup");
            ReceiveMaterial restored=new ReceiveMaterial();
            restored.onCreate(state);
            check(restored.opened==1&&AlertDialog.shown==1&&resolver.opens==2,"committed copy repeated on restore");
            ReceiveMaterial cancel=new ReceiveMaterial();
            cancel.incoming.uris.add(new Uri());
            resolver.block=true;resolver.opened=null;
            cancel.onCreate(null);cancel.onResume();AlertDialog.confirm.call(null,0);
            waitFor(()->resolver.opened!=null);
            cancel.onBackPressed();cancel.onPause();cancel.onDestroy();
            waitFor(()->resolver.opened.cancelled&&fileCount()==2);
            check(cancel.opened==0&&store.commits==1,"cancelled transfer published");
            resolver.block=false;
            ReceiveMaterial denied=new ReceiveMaterial();
            Uri revoked=new Uri();revoked.allowed=false;
            denied.incoming.uris.add(revoked);
            denied.onCreate(null);denied.onResume();AlertDialog.confirm.call(null,0);
            waitFor(()->denied.finishing);
            check(fileCount()==2&&resolver.opens==3&&store.commits==1,"permission denial ignored");
            ReceiveMaterial rollback=new ReceiveMaterial();
            rollback.incoming.uris.add(new Uri());
            store.fail=true;
            rollback.onCreate(null);rollback.onResume();AlertDialog.confirm.call(null,0);
            waitFor(()->rollback.finishing);
            check(fileCount()==2&&store.values.size()==1&&rollback.opened==0,"failed commit left new material");
            store.fail=false;
            ReceiveMaterial link=new ReceiveMaterial();
            link.incoming.clip=new ClipData(new Uri("https"));
            link.onCreate(null);link.onResume();
            check(AlertDialog.text.contains("https://provider/sample"),"link discarded");
            AlertDialog.confirm.call(null,0);
            waitFor(()->link.finishing);
            check(fileCount()==2&&store.values.size()==2&&link.opened==1,"shared link was opened as a file");

        }
        public static void main(String[] args)throws Exception{
            int code=1;
            try{transfer();code=0;}
            catch(Throwable error){error.printStackTrace();}
            finally{System.exit(code);}
        }
    }
"""


@unittest.skipUnless(JDK or shutil.which("javac"), "A JDK 17+ is needed for Android callback simulation")
class AndroidCallbacks(unittest.TestCase):
    def run_harness(self, classes, stubs, entry, code):
        with tempfile.TemporaryDirectory(prefix="eva-android-callbacks-") as name:
            folder = Path(name)
            sources = [APP / (stem + ".java") for stem in classes]
            for qualified, body in stubs.items():
                package, stem = qualified.rsplit(".", 1)
                source = folder / (stem + ".java")
                source.write_text(f"package {package};\n{body}", encoding="utf-8")
                sources.append(source)
            harness = folder / (entry + ".java")
            harness.write_text(code, encoding="utf-8")
            subprocess.run([JDK / "javac" if JDK else "javac", "--release", "17", "-encoding", "UTF-8",
                            "-d", folder, *sources, harness], check=True, cwd=folder, timeout=60)
            subprocess.run([JDK / "java" if JDK else "java", "-cp", folder, "ru.eva.envtest." + entry],
                           check=True, cwd=folder, timeout=20)

    def test_completion_cancellation_timeout_and_stale_results(self):
        self.run_harness(("DiscussionCapture", "PhoneContacts", "PhoneRequest"), STUBS,
                         "CallbackHarness", HARNESS)

    def test_share_confirmation_rotation_background_recreation_and_rollback(self):
        self.run_harness(("ReceiveMaterial", "MaterialImport"), {**STUBS, **MATERIAL_STUBS},
                         "TransferHarness", TRANSFER_HARNESS)

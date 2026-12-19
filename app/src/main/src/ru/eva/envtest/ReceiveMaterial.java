package ru.eva.envtest;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ForkJoinPool;

public final class ReceiveMaterial extends Activity {
    private static final String STORE="materials-inbox",TRANSFER_ID="eva.material.id";
    // Allow another share to proceed while a slow content provider finishes cancelling.
    private static final ExecutorService worker=Executors.newFixedThreadPool(2);
    // Main looper only. Android can destroy a background Activity without stopping
    // its process. In that case the saved id is all we get back, even during a copy.
    private static final HashMap<String,Transfer> active=new HashMap<>();
    // The marker and completed inbox entry share one preferences transaction.
    // Only explicit names recorded before opening a file can be recovered.
    private static final String PENDING="copy:";
    private static final Set<String> copying=java.util.concurrent.ConcurrentHashMap.newKeySet();

    static void recoverInterrupted(Context context){
        Context app=context.getApplicationContext();
        worker.execute(()->{
            try{recover(app);}
            catch(RuntimeException e){android.util.Log.w("EvaFiles","Could not check interrupted imports");}
        });
    }

    private static File documents(){
        return new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),"Codex");
    }

    static synchronized void recover(Context context){
        SharedPreferences store=context.getSharedPreferences(STORE,0);
        for(var item:store.getAll().entrySet()){
            String key=item.getKey();
            if(!key.startsWith(PENDING)||!(item.getValue() instanceof String))continue;
            String id=key.substring(PENDING.length());
            if(!id.matches("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}")||copying.contains(id)||!store.contains(key))continue;
            if(store.contains(id)){
                store.edit().remove(key).apply();
                continue;
            }
            File dir=documents();
            if(!dir.isDirectory()||!dir.canWrite())return;
            boolean cleared=true;
            for(String name:((String)item.getValue()).split("\\n")){
                if(!name.startsWith("eva-"+id+"-")||name.contains("/")||name.contains("\\"))continue;
                File file=new File(dir,name);
                if(file.exists()&&(!file.isFile()||!file.delete()))cleared=false;
            }
            if(cleared)store.edit().remove(key).apply();
        }
    }

    private AlertDialog confirmation;
    private Transfer transfer;
    private ShellStatus status;
    private boolean foreground;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        recoverInterrupted(this);
        Object retained=getLastNonConfigurationInstance();
        String id=state==null?null:state.getString(TRANSFER_ID);
        transfer=retained instanceof Transfer?(Transfer)retained:active.get(id);
        if(transfer!=null){
            progress();
            return;
        }
        // If Android restarted us after the commit, display the existing entry.
        if(id!=null&&getSharedPreferences(STORE,0).contains(id)){
            openInbox();
            return;
        }
        try{confirm(getIntent());}
        catch(RuntimeException invalid){fail("Не удалось прочитать переданные материалы");}
    }

    private void confirm(Intent intent){
        String action=intent.getAction();
        boolean selected=Intent.ACTION_PROCESS_TEXT.equals(action);
        boolean multiple=Intent.ACTION_SEND_MULTIPLE.equals(action);
        if(!selected&&!multiple&&!Intent.ACTION_SEND.equals(action)){
            fail("Выбери текст или файлы и нажми «Поделиться»");
            return;
        }
        CharSequence value=intent.getCharSequenceExtra(selected?Intent.EXTRA_PROCESS_TEXT:Intent.EXTRA_TEXT);
        Set<Uri> files=new LinkedHashSet<>();
        if(multiple){
            List<?> streams=intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if(streams!=null)for(Object entry:streams){
                if(!(entry instanceof Uri)){fail("Не удалось прочитать список файлов");return;}
                files.add((Uri)entry);
                if(files.size()>MaterialImport.MAX_FILES)break;
            }
        }else if(!selected){
            Object stream=intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if(stream instanceof Uri)files.add((Uri)stream);
            else if(stream!=null){fail("Не удалось прочитать выбранный файл");return;}
        }
        ClipData clip=intent.getClipData();
        if((multiple||files.isEmpty())&&clip!=null&&!selected){
            for(int i=0;i<clip.getItemCount();i++){
                ClipData.Item item=clip.getItemAt(i);
                Uri uri=item.getUri();
                if(uri!=null&&"content".equals(uri.getScheme()))files.add(uri);
                // Some share sheets carry a web link exclusively as a ClipData item.
                // Never coerceToText() here: it can open an unconfirmed provider stream.
                if(value==null||value.length()==0){
                    value=item.getText();
                    if((value==null||value.length()==0)&&uri!=null&&
                        ("https".equalsIgnoreCase(uri.getScheme())||"http".equalsIgnoreCase(uri.getScheme())))
                        value=uri.toString();
                }
                if(files.size()>MaterialImport.MAX_FILES)break;
            }
        }
        String text=value==null?"":value.toString();
        if(files.size()>MaterialImport.MAX_FILES||text.length()>MaterialImport.MAX_TEXT||
            files.isEmpty()&&text.trim().isEmpty()){
            fail("Выбери текст до 30 000 знаков или до 20 файлов");
            return;
        }
        confirmation=new AlertDialog.Builder(this).setTitle("Передать Еве?")
            .setMessage((files.isEmpty()?"":"Файлов — "+files.size()+"\n")+MaterialImport.preview(text))
            .setNegativeButton("Отмена",(d,w)->finish()).setOnCancelListener(d->finish())
            .setPositiveButton("В материалы",(d,w)->{
                if(transfer!=null||isFinishing()||isDestroyed())return;
                transfer=new Transfer(getApplicationContext(),text,new ArrayList<>(files));
                active.put(transfer.id,transfer);
                progress();
                if(foreground)transfer.attach(this);
                worker.execute(transfer);
            }).create();
        confirmation.show();
    }

    private void progress(){
        status=new ShellStatus(this,"Материалы","Сохраняю материалы…",true);
        status.action("Отменить",v->cancelTransfer());
        setContentView(status);
    }

    private void cancelTransfer(){
        if(transfer==null||transfer.cancel())finish();
        else status.update("Заканчиваю сохранение…");
    }

    @Override public void onBackPressed(){cancelTransfer();}

    @Override protected void onResume(){
        super.onResume();
        foreground=true;
        if(transfer!=null)transfer.attach(this);
    }

    @Override protected void onPause(){
        foreground=false;
        if(transfer!=null)transfer.detach(this);
        super.onPause();
    }

    @Override public Object onRetainNonConfigurationInstance(){return transfer;}

    @Override protected void onSaveInstanceState(Bundle state){
        if(transfer!=null)state.putString(TRANSFER_ID,transfer.id);
        super.onSaveInstanceState(state);
    }

    @Override protected void onDestroy(){
        if(confirmation!=null)confirmation.dismiss();
        if(transfer!=null){
            transfer.detach(this);
            if(isFinishing())transfer.cancel();
        }
        super.onDestroy();
    }

    private void openInbox(){
        try{
            startActivity(new Intent(this,MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));
        }catch(android.content.ActivityNotFoundException|SecurityException unavailable){
            Toast.makeText(this,"Материалы сохранены. Открой Еву вручную",Toast.LENGTH_LONG).show();
        }
        finish();
    }

    private void fail(String reason){
        Toast.makeText(this,reason,Toast.LENGTH_LONG).show();
        finish();
    }

    private static final class Transfer implements Runnable {
        final String id=UUID.randomUUID().toString();
        final Context context;
        final MaterialImport importer=new MaterialImport();
        final String text;
        final List<Uri> sources;
        final Handler main=new Handler(Looper.getMainLooper());
        private final CancellationSignal cancellation=new CancellationSignal();
        private volatile InputStream reading;
        private final ArrayList<String> reserved=new ArrayList<>();
        private boolean cancelling;
        // Owner and completion state are accessed only on the main looper.
        private ReceiveMaterial owner;
        private int current;
        private String error;
        private boolean complete,delivered;

        Transfer(Context context,String text,List<Uri> sources){
            this.context=context;this.text=text;this.sources=sources;
        }

        void attach(ReceiveMaterial activity){owner=activity;update();}
        void detach(ReceiveMaterial activity){if(owner==activity)owner=null;}

        boolean cancel(){
            if(cancelling)return true;
            if(complete||!importer.cancel())return false;
            cancelling=true;
            active.remove(id);
            // Both a remote provider and InputStream.close() can block the caller.
            ForkJoinPool.commonPool().execute(()->{
                cancellation.cancel();
                InputStream stream=reading;
                if(stream!=null)try{stream.close();}
                catch(IOException e){android.util.Log.w("EvaFiles","Could not cancel provider stream");}
            });
            return true;
        }

        private void update(){
            if(owner==null||delivered||cancelling||owner.isFinishing()||owner.isDestroyed())return;
            if(complete){
                delivered=true;
                if(error==null)owner.openInbox();
                else owner.fail("Материал не сохранён. "+error);
            }else if(current>0)owner.status.update("Сохраняю файл "+current+" из "+sources.size());
        }

        private JSONObject receive(Uri uri,File dir,ArrayList<File> created,byte[] buffer) throws IOException,JSONException{
            if(!"content".equals(uri.getScheme())||uri.getAuthority()==null||
                uri.getAuthority().contains("@")||uri.getAuthority().equals(context.getPackageName()+".petresult")||
                context.checkUriPermission(uri,android.os.Process.myPid(),android.os.Process.myUid(),
                    Intent.FLAG_GRANT_READ_URI_PERMISSION)!=PackageManager.PERMISSION_GRANTED)
                throw new IOException("Нет разрешения на выбранный файл");
            String name=null;
            try(Cursor c=context.getContentResolver().query(uri,
                    new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null,cancellation)){
                if(c!=null&&c.moveToFirst()){
                    int label=c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int size=c.getColumnIndex(OpenableColumns.SIZE);
                    if(label>=0)name=c.getString(label);
                    if(size>=0&&!c.isNull(size)&&c.getLong(size)>MaterialImport.FILE_LIMIT)
                        throw new IOException("Файл больше 25 МБ");
                }
            }catch(IllegalArgumentException|UnsupportedOperationException missing){
                // Providers can omit optional metadata. The stream still has a hard limit.
                name=null;
            }
            importer.check();
            String mime;
            try{mime=MaterialImport.mime(context.getContentResolver().getType(uri));}
            catch(IllegalArgumentException|UnsupportedOperationException missing){mime="";}
            name=MaterialImport.name(name,mime);
            importer.check();
            if(!dir.isDirectory()&&!dir.mkdirs()&&!dir.isDirectory())throw new IOException("Папка материалов недоступна");
            File dest=new File(dir,"eva-"+id+"-"+reserved.size()+"-"+name);
            if(dest.exists())throw new IOException("Имя файла уже занято");
            reserved.add(dest.getName());
            if(!context.getSharedPreferences(STORE,0).edit().putString(PENDING+id,String.join("\n",reserved)).commit())
                throw new IOException("Не удалось подготовить импорт");
            if(!dest.createNewFile())throw new IOException("Имя файла уже занято");
            created.add(dest);
            long size;
            try(AssetFileDescriptor descriptor=context.getContentResolver().openAssetFileDescriptor(uri,"r",cancellation);
                InputStream in=descriptor==null?null:descriptor.createInputStream();
                OutputStream out=new FileOutputStream(dest)){
                reading=in;
                size=importer.copy(in,out,buffer);
            }finally{reading=null;}
            return new JSONObject().put("name",name).put("path","/sdcard/Documents/Codex/"+dest.getName())
                .put("size",size).put("mime",mime).put("image",MaterialImport.photoName(name));
        }

        @Override public void run(){
            ArrayList<File> created=new ArrayList<>();
            String failure=null;
            copying.add(id);
            try{
                JSONArray files=new JSONArray();
                File dir=documents();
                byte[] buffer=new byte[32768];
                for(int i=0;i<sources.size();i++){
                    importer.check();
                    int index=i+1;
                    main.post(()->{current=index;update();});
                    files.put(receive(sources.get(i),dir,created,buffer));
                }
                JSONObject entry=new JSONObject().put("id",id).put("text",text).put("files",files)
                    .put("receivedAt",System.currentTimeMillis());
                importer.beginCommit();
                SharedPreferences inbox=context.getSharedPreferences(STORE,0);
                if(!inbox.edit().remove(PENDING+id).putString(id,entry.toString()).commit()){
                    inbox.edit().remove(id).apply();
                    throw new IOException("Не удалось записать список материалов");
                }
            }catch(Exception e){
                boolean cleared=true;
                for(File file:created)if(!file.delete())cleared=false;
                if(cleared)context.getSharedPreferences(STORE,0).edit().remove(PENDING+id).apply();
                else android.util.Log.w("EvaFiles","Could not remove incomplete import");
                if(e instanceof SecurityException)failure="Android не дал прочитать файл";
                else if(e.getClass()==IOException.class&&e.getMessage()!=null)failure=e.getMessage();
                else failure="Проверь доступ к файлу и свободное место";
            }finally{copying.remove(id);}
            String result=failure;
            main.post(()->{
                active.remove(id);
                error=result;
                complete=true;
                update();
            });
        }
    }

    static String pending(Context context){
        List<JSONObject> items=new ArrayList<>();
        for(var item:context.getSharedPreferences(STORE,0).getAll().entrySet()){
            if(item.getKey().startsWith(PENDING))continue;
            Object value=item.getValue();
            if(!(value instanceof String))continue;
            try{
                JSONObject entry=new JSONObject((String)value);
                if(!entry.optString("id").isEmpty()&&entry.optJSONArray("files")!=null)items.add(entry);
            }catch(JSONException invalid){android.util.Log.w("EvaFiles","Invalid material entry");}
        }
        items.sort((a,b)->Long.compare(b.optLong("receivedAt"),a.optLong("receivedAt")));
        return new JSONArray(items).toString();
    }

    static void remove(Context context,String id){
        if(id!=null)context.getSharedPreferences(STORE,0).edit().remove(id).apply();
    }
}

package ru.eva.envtest;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.OpenableColumns;
import android.widget.Toast;
import org.json.*;
import java.io.*;
import java.util.*;

public final class ReceiveMaterial extends Activity {
    private static final long FILE_LIMIT = 25L * 1024 * 1024;
    private static final String STORE = "materials-inbox";
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        Intent intent = getIntent();
        boolean selected = Intent.ACTION_PROCESS_TEXT.equals(intent.getAction());
        CharSequence value = intent.getCharSequenceExtra(selected ? Intent.EXTRA_PROCESS_TEXT : Intent.EXTRA_TEXT);
        String text = value == null ? "" : value.toString();
        LinkedHashSet<Uri> files = new LinkedHashSet<>();
        if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            ArrayList<Uri> streams = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (streams != null) files.addAll(streams);
        } else if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Uri stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (stream != null) files.add(stream);
        }
        if (files.isEmpty() && intent.getClipData() != null && !selected) {
            for (int i=0; i<intent.getClipData().getItemCount(); i++) {
                Uri uri=intent.getClipData().getItemAt(i).getUri();
                if (uri!=null) files.add(uri);
            }
        }
        if (files.size()>20 || text.length()>30000 || (files.isEmpty() && text.isEmpty())) {
            Toast.makeText(this,"Выбери текст до 30 000 знаков или до 20 файлов",Toast.LENGTH_LONG).show();
            finish(); return;
        }
        String preview = text.substring(0, Math.min(240,text.length()));
        new AlertDialog.Builder(this).setTitle("Передать Еве?")
            .setMessage((files.isEmpty()?"":"Файлов: "+files.size()+"\n")+preview)
            .setNegativeButton("Отмена",(d,w)->finish()).setOnCancelListener(d->finish())
            .setPositiveButton("В материалы",(d,w)->new Thread(()->receive(text,files)).start()).show();
    }
    private void receive(String text, Set<Uri> uris) {
        ArrayList<File> created=new ArrayList<>();
        try {
            JSONArray files=new JSONArray();
            File dir=new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),"Codex");
            for (Uri uri:uris) {
                if (uri==null || !"content".equals(uri.getScheme()) || uri.getAuthority()==null ||
                    uri.getAuthority().contains("@") || uri.getAuthority().equals(getPackageName()+".petresult") ||
                    checkUriPermission(uri,android.os.Process.myPid(),android.os.Process.myUid(),Intent.FLAG_GRANT_READ_URI_PERMISSION)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
                    throw new IOException("Нет разрешения на выбранный файл");
                String name="Файл";
                try(Cursor c=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)) {
                    if(c!=null && c.moveToFirst() && c.getString(0)!=null) name=c.getString(0);
                }
                name=name.replaceAll("[/\\\\\\p{Cntrl}]","_");
                if(name.length()>100)name=name.substring(name.length()-100);
                if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("Папка материалов недоступна");
                File dest=File.createTempFile("eva-", "-"+name, dir);
                created.add(dest);
                long size=0;
                try(InputStream in=getContentResolver().openInputStream(uri);OutputStream out=new FileOutputStream(dest)){
                    if(in==null)throw new IOException("Не удалось открыть файл");
                    byte[] buf=new byte[32768]; int n;
                    while((n=in.read(buf))!=-1){size+=n;if(size>FILE_LIMIT)throw new IOException("Файл больше 25 МБ");out.write(buf,0,n);}
                }
                String mime=getContentResolver().getType(uri);
                files.put(new JSONObject().put("name",name).put("path","/sdcard/Documents/Codex/"+dest.getName()).put("size",size).put("image",mime!=null&&mime.startsWith("image/")));
            }
            String id=UUID.randomUUID().toString();
            JSONObject entry=new JSONObject().put("id",id).put("text",text).put("files",files);
            if(!getSharedPreferences(STORE,0).edit().putString(id,entry.toString()).commit())throw new IOException("Не удалось сохранить материал");
            runOnUiThread(()->{startActivity(new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP));finish();});
        } catch(Exception e) {
            for(File f:created)f.delete();
            runOnUiThread(()->{Toast.makeText(this,"Материал не сохранён: "+e.getMessage(),Toast.LENGTH_LONG).show();finish();});
        }
    }
    static String pending(Context context) {
        JSONArray items=new JSONArray();
        for(Object value:context.getSharedPreferences(STORE,0).getAll().values())
            try{items.put(new JSONObject((String)value));}catch(JSONException ignored){}
        return items.toString();
    }
    static void remove(Context context,String id){context.getSharedPreferences(STORE,0).edit().remove(id).apply();}
}

package ru.eva.envtest;

import android.content.Context;
import android.os.Environment;
import android.util.Base64;
import org.json.JSONObject;
import java.io.*;
import java.util.UUID;

/** One transient view of the app at the instant the user tapped the pet. */
final class PetScreenTask {
    static final String EXTRA="ru.eva.extra.SCREEN_TASK";
    final String id=UUID.randomUUID().toString();
    final String app;
    private String image,error="Экран ещё загружается";
    private File saved;
    private static volatile PetScreenTask latest;
    PetScreenTask(String app){this.app=app;latest=this;}
    static PetScreenTask find(String id){
        PetScreenTask task=latest;
        return task!=null&&task.id.equals(id)?task:null;
    }
    // Keep the existing key so explicit choices survive application updates.
    static boolean enabled(Context context){return context.getSharedPreferences("eva-screen-task",0).getBoolean("screen",false);}
    static void setEnabled(Context context,boolean enabled){
        context.getSharedPreferences("eva-screen-task",0).edit().putBoolean("screen",enabled).apply();
    }
    synchronized void complete(String data,String reason){image=data;error=reason;}
    synchronized String material(){
        try{
            if(saved==null){
                if(image==null)return new JSONObject().put("error",error==null?"Снимок недоступен":error).toString();
                File dir=new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),"Codex");
                if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException();
                File dest=File.createTempFile("app-screen-",".jpg",dir);
                try(FileOutputStream out=new FileOutputStream(dest)){out.write(Base64.decode(image,Base64.DEFAULT));}
                catch(Exception e){dest.delete();throw e;}
                saved=dest;image=null;
            }
            return new JSONObject().put("path","/sdcard/Documents/Codex/"+saved.getName()).put("app",app).toString();
        }catch(Exception e){return "{\"error\":\"Не удалось сохранить снимок приложения\"}";}
    }
    static void release(String id){if(find(id)!=null)latest=null;}
}

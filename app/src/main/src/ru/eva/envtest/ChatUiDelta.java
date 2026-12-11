package ru.eva.envtest;

import android.content.res.AssetManager;
import android.system.Os;
import java.io.*;

/** Optional update for personal APKs that preserve an existing configured runtime. */
final class ChatUiDelta {
    static boolean install(AssetManager assets, File root, File marker, String target)throws Exception{
        InputStream metadata;
        try{metadata=assets.open("chat-ui-update/versions");}catch(FileNotFoundException absent){return false;}
        try(BufferedReader versions=new BufferedReader(new InputStreamReader(metadata,"US-ASCII"))){
            if(!marker.isFile())return false;
            try(BufferedReader previous=new BufferedReader(new FileReader(marker))){
                String from=versions.readLine();
                if(from==null||!from.equals(previous.readLine())||!target.equals(versions.readLine()))return false;
            }
        }
        for(String name:new String[]{"app.js","style.css","question-options.js"}){
            File dir=new File(root,"root/codex-mobile"),tmp=File.createTempFile("ui-",".tmp",dir);
            try{
                try(InputStream in=assets.open("chat-ui-update/"+name);FileOutputStream out=new FileOutputStream(tmp)){
                    byte[] buffer=new byte[32768];int n;
                    while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
                    out.getFD().sync();
                }
                Os.rename(tmp.getAbsolutePath(),new File(dir,name).getAbsolutePath());
            }finally{tmp.delete();}
        }
        return true;
    }
}

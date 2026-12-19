package ru.eva.envtest;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

public final class MaterialImportTest {
    private static void check(boolean value,String what){
        if(!value)throw new AssertionError(what);
    }

    private static final class VirtualFile extends InputStream {
        private long remaining;
        VirtualFile(long size){remaining=size;}
        @Override public int read(byte[] b,int off,int len){
            if(remaining==0)return -1;
            int n=(int)Math.min(remaining,len);
            remaining-=n;
            return n;
        }
        @Override public int read(){if(remaining==0)return -1;remaining--;return 17;}
    }

    public static void main(String[] args)throws Exception{
        check(MaterialImport.name(null).equals("Файл")&&MaterialImport.name("..").equals("Файл"),"Empty name");
        check(MaterialImport.name("папка/запись\\тест\n.mp3").equals("папка_запись_тест_.mp3"),"Unsafe path separator");
        check(!MaterialImport.name("A\u202e.jpg").contains("\u202e"),"Right-to-left override");
        for(String prefix:new String[]{"Я","甲","☕","🚀","🎁в"}){
            String name=MaterialImport.name(prefix.repeat(250)+".docx");
            check(name.length()<=100&&name.getBytes(StandardCharsets.UTF_8).length<=192,"Oversize filename");
            check(name.endsWith(".docx")&&StandardCharsets.UTF_8.newEncoder().canEncode(name),"Broken extension or surrogate");
        }
        String text="я".repeat(239)+"📄 ещё текст";
        check(MaterialImport.preview(text).equals("я".repeat(239)+"…"),"Preview split a surrogate pair");
        check(MaterialImport.mime(" AUDIO/OGG; codecs=Opus ").equals("audio/ogg"),"Lost audio type");
        check(MaterialImport.mime(null).isEmpty()&&MaterialImport.mime("bad type").isEmpty(),"Malformed MIME");
        check(MaterialImport.name(null,"image/png").equals("Файл.png"),"Missing provider label");
        check(MaterialImport.name("Из чата","image/jpeg").equals("Из чата.jpg"),"Missing photo extension");
        check(MaterialImport.name("файл.JPEG","image/jpeg").equals("файл.JPEG"),"Double photo extension");
        check(MaterialImport.photoName("Фото.WEBP")&&!MaterialImport.photoName("Чертёж.svg")&&
            !MaterialImport.photoName("Фото.png.pdf"),"Unsupported photo type marked as a native image");

        MaterialImport job=new MaterialImport();
        byte[] buffer=new byte[32768];
        long limit=25L*1024*1024;
        check(MaterialImport.FILE_LIMIT==limit&&MaterialImport.MAX_FILES==20&&MaterialImport.MAX_TEXT==30000,"Import limits changed");
        check(job.copy(new VirtualFile(limit),OutputStream.nullOutputStream(),buffer)==limit,"Exact file limit");
        try{
            job.copy(new VirtualFile(limit+1),OutputStream.nullOutputStream(),buffer);
            throw new AssertionError("Oversize file was saved");
        }catch(IOException expected){check(expected.getMessage().contains("25"),"Wrong error");}
        byte[] sample={11,12,13,14};
        ByteArrayInputStream stalled=new ByteArrayInputStream(sample){
            boolean first=true;
            @Override public int read(byte[] bytes,int off,int len){
                if(first){first=false;return 0;}
                return super.read(bytes,off,len);
            }
        };
        ByteArrayOutputStream saved=new ByteArrayOutputStream();
        check(job.copy(stalled,saved,buffer)==sample.length&&Arrays.equals(sample,saved.toByteArray()),
            "A zero-byte read must not loop forever or lose data");
        MaterialImport aborted=new MaterialImport();
        ByteArrayOutputStream target=new ByteArrayOutputStream(){
            @Override public void write(byte[] bytes,int off,int len){
                super.write(bytes,off,len);
                aborted.cancel();
            }
        };
        try{
            aborted.copy(new VirtualFile(3L*buffer.length),target,buffer);
            throw new AssertionError("Cancelled import completed");
        }catch(InterruptedIOException expected){check(target.size()==buffer.length,"Copied after cancellation");}
        try{aborted.beginCommit();throw new AssertionError("Cancelled import published");}
        catch(InterruptedIOException expected){/* Cancellation won the race. */}
        job.beginCommit();
        check(!job.cancel(),"Committed material can no longer be cancelled");
        try{job.beginCommit();throw new AssertionError("Same material published twice");}
        catch(IllegalStateException expected){/* Exactly one commit. */}
        System.out.println("Material imports: names, limits, transient reads, cancellation and single commit passed.");
    }
}

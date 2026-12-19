package ru.eva.envtest;

import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.io.OutputStream;
import java.util.Locale;

/** One confirmed share. The activity can be recreated while the worker still copies it. */
final class MaterialImport {
    static final int MAX_FILES=20,MAX_TEXT=30000;
    static final long FILE_LIMIT=25L*1024*1024;
    private boolean cancelled,committing;

    synchronized boolean cancel(){
        if(committing)return false;
        cancelled=true;
        return true;
    }

    synchronized void check() throws InterruptedIOException{
        if(cancelled||Thread.currentThread().isInterrupted())throw new InterruptedIOException("Передача отменена");
    }

    synchronized void beginCommit() throws InterruptedIOException{
        check();
        if(committing)throw new IllegalStateException("Material is already committing");
        committing=true;
    }

    long copy(InputStream in,OutputStream out,byte[] buffer)throws IOException{
        if(in==null)throw new IOException("Не удалось открыть выбранный файл");
        long total=0;
        for(;;){
            check();
            int n=in.read(buffer);
            if(n<0)return total;
            if(n==0){
                int next=in.read();
                if(next<0)return total;
                buffer[0]=(byte)next;
                n=1;
            }
            if(total+n>FILE_LIMIT)throw new IOException("Файл больше 25 МБ");
            check();
            out.write(buffer,0,n);
            total+=n;
        }
    }

    static String preview(String text){
        if(text.length()<=240)return text;
        int end=Character.isHighSurrogate(text.charAt(239))?239:240;
        return text.substring(0,end)+"…";
    }

    static String mime(String type){
        if(type==null||type.length()>256)return "";
        int extra=type.indexOf(';');
        String value=(extra<0?type:type.substring(0,extra)).trim().toLowerCase(Locale.ROOT);
        return value.matches("[a-z0-9.+_-]+/[a-z0-9.+_-]+")?value:"";
    }

    // Keep imported photos addressable by /chat-image even when the provider
    // only supplies a name like "Screenshot" or omits DISPLAY_NAME altogether.
    static String name(String value,String mime){
        String label=name(value);
        if(photoName(label))return label;
        String suffix=switch(mime){
            case "image/jpeg","image/jpg"->".jpg";
            case "image/png"->".png";
            case "image/webp"->".webp";
            case "image/gif"->".gif";
            default->"";
        };
        return suffix.isEmpty()?label:name(label+suffix);
    }

    static boolean photoName(String name){
        String lower=name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".jpg")||lower.endsWith(".jpeg")||lower.endsWith(".png")||
            lower.endsWith(".gif")||lower.endsWith(".webp");
    }

    static String name(String value){
        if(value==null)return "Файл";
        // Keep the extension and leave room for Android's temporary-file prefix.
        // Length in UTF-16 alone does not bound the number of bytes on disk.
        StringBuilder safe=new StringBuilder();
        int bytes=0;
        for(int i=value.length();i>0&&safe.length()<100;){
            int cp=value.codePointBefore(i);
            i-=Character.charCount(cp);
            if(cp=='/'||cp=='\\'||Character.isISOControl(cp)||Character.getType(cp)==Character.SURROGATE||
                cp>=0x202a&&cp<=0x202e||cp>=0x2066&&cp<=0x2069)cp='_';
            bytes+=cp<0x80?1:cp<0x800?2:cp<0x10000?3:4;
            if(bytes>192||safe.length()+Character.charCount(cp)>100)break;
            safe.appendCodePoint(cp);
        }
        String result=safe.reverse().toString().trim();
        return result.isEmpty()||result.equals(".")||result.equals("..")?"Файл":result;
    }
}

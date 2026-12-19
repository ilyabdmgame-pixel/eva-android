package ru.eva.envtest;

import android.content.ContentResolver;
import android.database.Cursor;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ForkJoinPool;
import java.util.function.BiConsumer;
import org.json.JSONArray;
import org.json.JSONObject;

/** One authorized lookup at a time. Never hold the Activity while a provider is blocked. */
final class PhoneContacts {
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private CancellationSignal current;
    private BiConsumer<JSONArray,String> receiver;
    private final Runnable timeout=()->{
        BiConsumer<JSONArray,String> reply=receiver;
        cancel();
        if(reply!=null)reply.accept(null,PhoneRequest.EXPIRED);
    };

    void search(ContentResolver resolver,String query,long remaining,BiConsumer<JSONArray,String> reply){
        if(remaining<=0){reply.accept(null,PhoneRequest.EXPIRED);return;}
        if(current!=null){reply.accept(null,"Поиск контактов ещё идёт");return;}
        CancellationSignal signal=new CancellationSignal();
        current=signal;
        receiver=reply;
        main.postDelayed(timeout,remaining);
        worker.execute(()->read(resolver,query.toLowerCase(Locale.ROOT),signal));
    }

    private void read(ContentResolver resolver,String query,CancellationSignal signal){
        JSONArray found=new JSONArray();
        String error=null;
        try(Cursor cursor=resolver.query(Phone.CONTENT_URI,new String[]{Phone.DISPLAY_NAME,Phone.NUMBER},
            null,null,null,signal)){
            if(cursor==null)error="Не удалось прочитать контакты";
            else while(cursor.moveToNext()){
                signal.throwIfCanceled();
                String name=cursor.getString(0);
                if(name!=null&&name.toLowerCase(Locale.ROOT).contains(query))
                    found.put(new JSONObject().put("name",name).put("number",cursor.getString(1)));
            }
        }catch(SecurityException denied){error="Android не предоставил доступ к контактам";}
        catch(Exception unavailable){error="Не удалось прочитать контакты";}
        String reason=error;
        main.post(()->{
            if(current!=signal)return;
            BiConsumer<JSONArray,String> reply=receiver;
            clear();
            reply.accept(reason==null?found:null,reason);
        });
    }

    void cancel(){
        CancellationSignal signal=current;
        clear();
        if(signal!=null)ForkJoinPool.commonPool().execute(signal::cancel);
    }

    private void clear(){
        main.removeCallbacks(timeout);
        current=null;
        receiver=null;
    }
}

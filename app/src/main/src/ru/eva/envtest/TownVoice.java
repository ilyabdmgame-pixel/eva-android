package ru.eva.envtest;

import android.media.*;
import android.os.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.*;

final class TownVoice {
 private final TownService host;
 private final Handler main=new Handler(Looper.getMainLooper());
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private volatile int generation;
 private MediaPlayer player;
 private String utterance="";
 private volatile HttpURLConnection inFlight;
 TownVoice(TownService host){this.host=host;}
 void stop(){
  generation++;utterance="";
  HttpURLConnection connection=inFlight;if(connection!=null)connection.disconnect();
  if(player!=null){player.release();player=null;}
 }
 void destroy(){stop();worker.shutdownNow();}
 void stop(String id){if(!id.isEmpty()&&id.equals(utterance))stop();}
 void speak(JSONObject o,Messenger reply){
  stop();
  String text=o.optString("text").trim(),id=o.optString("id");
  if(text.length()==0||text.length()>65000)return;
  utterance=id;
  part(generation,o,reply,id,text,0);
 }
 private void part(int gen,JSONObject options,Messenger reply,String id,String text,int start){
  if(gen!=generation)return;
  if(start>=text.length()){utterance="";signal(reply,"spoken",id);return;}
  int end=Math.min(start+550,text.length());
  if(end<text.length()){
   int stop=text.lastIndexOf(". ",end);if(stop<start+100)stop=text.lastIndexOf(' ',end);
   if(stop>start)end=stop+1;
  }
  if(end>start+1&&end<text.length()&&Character.isHighSurrogate(text.charAt(end-1)))end--;
  final int next=end;
  worker.execute(()->{
   File wav=null;HttpURLConnection c=null;
   try{
    if(gen!=generation)return;
    c=host.local("/speech-silero");inFlight=c;
    c.setReadTimeout(75000);
    JSONObject body=new JSONObject().put("voice","silero-kseniya").put("text",text.substring(start,next)).put("accent",options.optBoolean("accent",true)).put("yo",options.optBoolean("yo",true));
    try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}
    wav=File.createTempFile("town-voice-",".wav",host.getCacheDir());
    try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(wav)){
     byte[] buf=new byte[16384];int n,total=0;while((n=in.read(buf))!=-1){if(gen!=generation||(total+=n)>16000000)throw new IOException();out.write(buf,0,n);}
    }
    final File file=wav;wav=null;
    main.post(()->{
     try{
      if(gen!=generation)return;
      MediaPlayer p=new MediaPlayer();player=p;
      p.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
      float volume=(float)Math.max(0,Math.min(1,options.optDouble("volume",1)));
      p.setVolume(volume,volume);
      p.setDataSource(file.getAbsolutePath());
      p.setOnPreparedListener(mp->{
       if(gen!=generation)return;
       float speed=1;
       try{
        float rate=(float)Math.max(.6,Math.min(1.8,options.optDouble("rate",1)));
        mp.setPlaybackParams(mp.getPlaybackParams().setSpeed(rate));speed=rate;
       }catch(RuntimeException ignored){}
       try{mp.start();}
       catch(RuntimeException failure){stop();signal(reply,"voiceError",id);return;}
       int duration=0;
       try{duration=Math.round(mp.getDuration()/speed);}catch(RuntimeException ignored){}
       try{
        signal(reply,new JSONObject().put("op","voiceStart").put("id",id)
          .put("from",start).put("to",next).put("duration",duration));
       }catch(JSONException ignored){}
      });
      p.setOnCompletionListener(mp->{if(gen==generation){mp.release();player=null;part(gen,options,reply,id,text,next);}});
      p.setOnErrorListener((mp,a,b)->{if(gen==generation){stop();signal(reply,"voiceError",id);}return true;});
      p.prepareAsync();
     }catch(Exception e){if(gen==generation){stop();signal(reply,"voiceError",id);}}finally{file.delete();}
    });
   }catch(Exception e){main.post(()->{if(gen==generation)signal(reply,"voiceError",id);});}
   finally{if(wav!=null)wav.delete();if(c!=null)c.disconnect();if(inFlight==c)inFlight=null;}
  });
 }
 private void signal(Messenger reply,String op,String id){
  try{signal(reply,new JSONObject().put("op",op).put("id",id));}catch(JSONException ignored){}
 }
 private void signal(Messenger reply,JSONObject payload){
  try{Message m=Message.obtain();Bundle b=new Bundle();b.putString("json",payload.toString());m.setData(b);reply.send(m);}catch(Exception ignored){}
 }
}

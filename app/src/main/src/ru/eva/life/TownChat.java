package ru.eva.life;

import android.Manifest;
import android.content.*;
import android.content.pm.*;
import android.os.*;
import android.speech.*;
import android.speech.tts.*;
import ru.eva.envtest.CodexService;
import ru.eva.envtest.AndroidVoices;
import org.json.*;
import java.util.*;

final class TownChat {
 static final int MIC_PERMISSION=742;
 private final Home home;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private final Messenger inbox;
 private Messenger channel;
 private String queuedRequest;
 private boolean active,bound,askingMic;
 private long pollAt;
 private SpeechRecognizer mic;
 private TextToSpeech tts;
 private boolean ttsReady;
 private final AndroidVoices voices=new AndroidVoices();
 private String utterance="";
 private long playback;
 private Runnable waitingSpeech;
 TownChat(Home activity){
  home=activity;
  inbox=new Messenger(new Handler(Looper.getMainLooper(),m->{
   try{
    JSONObject data=new JSONObject(m.getData().getString("json","{}"));
    if("state".equals(data.optString("op")))pollAt=0;
    if(active)home.townEvent(data);
   }catch(JSONException ignored){}return true;
  }));
 }
 private void event(String op,String key,String value){
  try{home.townEvent(new JSONObject().put("op",op).put(key,value));}catch(JSONException ignored){}
 }
 private void error(String op,String value){event(op,"error",value);}
 private final ServiceConnection link=new ServiceConnection(){
  public void onServiceConnected(ComponentName n,IBinder b){
   channel=new Messenger(b);pollAt=0;
   String queued=queuedRequest;queuedRequest=null;
   if(queued!=null)request(queued);
   request("{\"op\":\"state\"}");
  }
  public void onServiceDisconnected(ComponentName n){channel=null;pollAt=0;error("state","Связь с чатом прервалась.");}
 };
 void resume(){
  active=true;
  if(ttsReady&&tts!=null){
   if(voices.engineChanged(tts)){tts.shutdown();tts=null;ttsReady=false;}
   else voices.refresh(tts);
  }
 }
 private void bind(){
  if(!bound)try{bound=home.bindService(new Intent(home,ru.eva.envtest.TownService.class),link,Context.BIND_AUTO_CREATE);}catch(RuntimeException ignored){}
 }
 void pause(){
  active=false;cancelMic();if(tts!=null)tts.stop();utterance="";waitingSpeech=null;
  if(bound){home.unbindService(link);bound=false;}channel=null;queuedRequest=null;pollAt=0;
 }
 void destroy(){if(tts!=null)tts.shutdown();}
 void request(String raw){
  try{
   JSONObject o=new JSONObject(raw);String op=o.getString("op");
   if(!active||!op.matches("state|read|send|synthesize|stopVoice|stream"))return;
   if(channel==null){
    if(op.equals("stopVoice")||op.equals("stream"))return;
    boolean state=op.equals("state");
    if(state&&!o.optBoolean("activate")&&!CodexService.running())return;
    bind();
    if(!state){
     if(bound&&queuedRequest==null)queuedRequest=raw;
     else if(op.equals("synthesize"))event("voiceError","id",o.optString("id"));
     else error(op,"Чат Евы запускается. Попробуй через пару секунд.");
    }
    return;
   }
   long now=SystemClock.elapsedRealtime();
   if(op.equals("state")){if(pollAt!=0&&now-pollAt<22000)return;pollAt=now;}
   Message m=Message.obtain();m.replyTo=inbox;Bundle b=new Bundle();b.putString("json",raw);m.setData(b);channel.send(m);
  }catch(Exception ignored){error("send","Связь прервалась. Сообщение можно повторить.");}
 }
 void microphone(){
  if(mic!=null){mic.stopListening();return;}
  if(home.checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){
   askingMic=true;home.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},MIC_PERMISSION);return;
  }
  try{
   if(!SpeechRecognizer.isRecognitionAvailable(home)){
     error("mic","В Android не выбран сервис распознавания речи.");return;
   }
   mic=ru.eva.envtest.ChatSpeechRecognizer.create(home);
   mic.setRecognitionListener(new RecognitionListener(){
    public void onReadyForSpeech(Bundle b){event("mic","status","listening");}
    public void onResults(Bundle b){ArrayList<String> lines=b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);cancelMic();if(lines!=null&&!lines.isEmpty())event("mic","text",lines.get(0));else error("mic","Не расслышала. Попробуй ещё раз.");}
    public void onError(int code){cancelMic();error("mic",code==7||code==6?"Не расслышала. Попробуй ещё раз.":"Голосовой ввод недоступен ("+code+").");}
    public void onBeginningOfSpeech(){} public void onRmsChanged(float v){} public void onBufferReceived(byte[] b){} public void onEndOfSpeech(){} public void onPartialResults(Bundle b){} public void onEvent(int n,Bundle b){}
   });
   Intent i=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE,"ru-RU");
   mic.startListening(i);event("mic","status","listening");
  }catch(Exception e){cancelMic();error("mic","Не удалось включить микрофон.");}
 }
 void permission(boolean granted){if(!askingMic)return;askingMic=false;if(granted)handler.post(()->microphone());else error("mic","Для диктовки разреши микрофон.");}
 void cancelMic(){if(mic!=null){SpeechRecognizer current=mic;mic=null;current.cancel();current.destroy();}}
 void stopSpeech(String id){
  if(utterance.equals(id)){utterance="";waitingSpeech=null;if(tts!=null)tts.stop();}
  if(queuedRequest!=null)try{
   JSONObject pending=new JSONObject(queuedRequest);
   if("synthesize".equals(pending.optString("op"))&&id.equals(pending.optString("id")))queuedRequest=null;
  }catch(JSONException ignored){}
  if(channel!=null)try{request(new JSONObject().put("op","stopVoice").put("id",id).toString());}catch(JSONException ignored){}
 }
 void speak(String id,String text,float rate,float pitch,float volume,String selected){
  if(!active||text.isEmpty())return;
  utterance=id;
  Runnable next=()->{if(utterance.equals(id)&&active)play(id,text,rate,pitch,volume,selected);};
  if(ttsReady){next.run();return;}
  waitingSpeech=next;
  if(tts==null)tts=new TextToSpeech(home,status->handler.post(()->{
   if(tts==null)return;
   ttsReady=status==TextToSpeech.SUCCESS;
   if(ttsReady)voices.refresh(tts);
   Runnable pending=waitingSpeech;waitingSpeech=null;
   if(!ttsReady){tts.shutdown();tts=null;}
   if(pending!=null)pending.run();
  }));
 }
 private void play(String id,String text,float rate,float pitch,float volume,String selected){
  if(!ttsReady||!voices.apply(tts,selected)){utterance="";event("voiceError","id",id);return;}
  tts.setPitch(Math.max(.5f,Math.min(2f,pitch)));
  tts.setSpeechRate(Math.max(.5f,Math.min(2f,rate)));
  Bundle params=new Bundle();params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME,Math.max(0f,Math.min(1f,volume)));
  // Engine offsets are relative to each chunk. Only send indices for the
  // current utterance. Callbacks can arrive on binder threads after a stop.
  Map<String,int[]> chunks=new HashMap<>();
  long turn=++playback;
  int total=text.length();
  tts.setOnUtteranceProgressListener(new UtteranceProgressListener(){
   private boolean current(String key){return active&&turn==playback&&id.equals(utterance)&&chunks.containsKey(key);}
   private void position(String key,int from,int to,boolean range){
    handler.post(()->{
     if(!current(key))return;
     int[] chunk=chunks.get(key);
     int length=chunk[1]-chunk[0];
     if(range&&(from<0||to<=from||to>length))return;
     try{
      home.townEvent(new JSONObject().put("op",range?"voiceRange":"voiceStart").put("id",id)
        .put("from",chunk[0]+from).put("to",range?chunk[0]+to:chunk[1]));
     }catch(JSONException ignored){}
    });
   }
   public void onStart(String key){position(key,0,0,false);}
   public void onRangeStart(String key,int from,int to,int frame){position(key,from,to,true);}
   public void onDone(String key){handler.post(()->{
    if(current(key)&&chunks.get(key)[1]==total){utterance="";event("spoken","id",id);}
   });}
   public void onStop(String key,boolean interrupted){handler.post(()->{
    if(current(key)){utterance="";event("voiceStop","id",id);}
   });}
   public void onError(String key){handler.post(()->{
    if(current(key)){utterance="";if(tts!=null)tts.stop();event("voiceError","id",id);}
   });}
  });
  int limit=TextToSpeech.getMaxSpeechInputLength()-1;
  for(int start=0;start<text.length();){
   int end=Math.min(start+limit,text.length());
   if(end<text.length()){int word=text.lastIndexOf(' ',end);if(word>start)end=word;}
   if(end>start+1&&end<text.length()&&Character.isHighSurrogate(text.charAt(end-1)))end--;
   String key="town-"+turn+"-"+start;
   chunks.put(key,new int[]{start,end});
   if(tts.speak(text.substring(start,end),start==0?TextToSpeech.QUEUE_FLUSH:TextToSpeech.QUEUE_ADD,params,key)==TextToSpeech.ERROR){utterance="";tts.stop();event("voiceError","id",id);break;}
   start=end;
  }
 }
}

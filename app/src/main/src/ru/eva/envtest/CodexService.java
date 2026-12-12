package ru.eva.envtest;
import android.app.*;
import android.content.*;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.os.*;
import java.io.*;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Foreground owner of Eva's private Linux runtime. No Activity owns the child. */
public final class CodexService extends Service {
 public final class LocalBinder extends Binder { public CodexService get(){return CodexService.this;} }
 public interface Listener {void changed();}
 public volatile String url="",status="Запускаю Еву…";
 private Listener listener;private java.lang.Process process;
 private PetOverlay pet;
 private boolean notificationShowsPet;
 private static CodexService active;
 private ConnectivityManager networkManager;
 private ConnectivityManager.NetworkCallback dnsChanges;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private final ExecutorService io=Executors.newSingleThreadExecutor();
 private final AtomicBoolean starting=new AtomicBoolean();
 public static boolean running(){return active!=null;}
 public void attach(Listener l){listener=l;l.changed();}
 public void detach(Listener l){if(listener==l)listener=null;}
 private void report(String text){handler.post(()->{status=text;if(listener!=null)listener.changed();});}
 @Override public void onCreate(){super.onCreate();try{
  active=this;
  notificationShowsPet=petNotificationEnabled();
  startForeground(11,notification(notificationShowsPet));
  watchRuntimeNetwork();
  try{pet=new PetOverlay(this);applyPetPresentation();}catch(RuntimeException error){android.util.Log.w("EvaPet","Could not initialise overlay",error);}
  retry();
 }catch(Exception e){report("Ошибка запуска: "+e.getMessage());}}
 private void watchRuntimeNetwork(){
  networkManager=getSystemService(ConnectivityManager.class);
  if(networkManager==null)return;
  dnsChanges=new ConnectivityManager.NetworkCallback(){
   @Override public void onLinkPropertiesChanged(Network network,LinkProperties properties){
    if(network.equals(networkManager.getActiveNetwork()))syncDns(properties);
   }
  };
  try{networkManager.registerDefaultNetworkCallback(dnsChanges);}catch(RuntimeException e){dnsChanges=null;}
 }
 private void syncDns(LinkProperties properties){
  if(properties==null)return;
  try{RuntimeDns.update(new File(getFilesDir(),"rootfs"),properties.getDnsServers());}
  catch(IOException e){android.util.Log.w("EvaRuntime","Could not update the local resolver",e);}
 }
 private boolean petNotificationEnabled(){
  return PetOverlay.enabled(this)&&android.provider.Settings.canDrawOverlays(this);
 }
 private Notification notification(boolean enabled){
  NotificationManager manager=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
  Notification.Builder builder;
  if(Build.VERSION.SDK_INT>=26){
   manager.createNotificationChannel(new NotificationChannel("eva_runtime","Среда Eva",NotificationManager.IMPORTANCE_LOW));
   builder=new Notification.Builder(this,"eva_runtime");
  }else builder=new Notification.Builder(this);
  int flags=PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE;
  builder.setSmallIcon(android.R.drawable.stat_notify_chat).setContentTitle("Ева")
    .setContentText(enabled?"Ева может появляться поверх приложений":"Личная помощница работает")
    .setVisibility(Notification.VISIBILITY_PRIVATE).setOngoing(true).setOnlyAlertOnce(true)
    .setContentIntent(PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),flags));
  if(enabled){
   Intent open=new Intent(this,MainActivity.class).setAction(PetOverlay.OPEN_CHAT)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
   Intent stop=new Intent(this,CodexService.class).setAction(PetOverlay.STOP);
   builder.addAction(android.R.drawable.ic_menu_view,"Чат",PendingIntent.getActivity(this,1,open,flags))
      .addAction(android.R.drawable.ic_menu_close_clear_cancel,"Скрыть Еву",PendingIntent.getService(this,2,stop,flags));
  }
  return builder.build();
 }
 void openPetMap(){if(pet!=null)pet.requestSupportMap();}
 public static void desktopVisibilityChanged(){
  CodexService service=active;
  if(service!=null)service.handler.post(()->{if(active==service&&service.pet!=null)service.pet.sync();});
 }
 static void refreshPet(){
  CodexService service=active;
  if(service==null)return;
  service.applyPetPresentation();
  boolean enabled=service.petNotificationEnabled();
  if(enabled==service.notificationShowsPet)return;
  service.notificationShowsPet=enabled;
  service.getSystemService(NotificationManager.class).notify(11,service.notification(enabled));
 }
 private void applyPetPresentation(){
  if(pet!=null)pet.setPresentation(MainActivity.petPresentation());
 }
 @Override public int onStartCommand(Intent intent,int flags,int id){
  if(intent!=null&&PetOverlay.STOP.equals(intent.getAction())){
   PetOverlay.setEnabled(this,false);
   refreshPet();
  }
  return START_NOT_STICKY;
 }
 @Override public void onConfigurationChanged(android.content.res.Configuration configuration){
  super.onConfigurationChanged(configuration);
  if(pet!=null)pet.configurationChanged();
 }
 @Override public IBinder onBind(Intent i){return new LocalBinder();}
 public void retry(){
  if(!url.isEmpty()||io.isShutdown()||!starting.compareAndSet(false,true))return;
  io.execute(()->{try{startProcess();}finally{starting.set(false);}});
 }
 private void unpack(String asset,File root,String expected)throws Exception{
  File archive=new File(getCacheDir(),asset);
  try{
   MessageDigest hash=MessageDigest.getInstance("SHA-256");
   try(InputStream in=new DigestInputStream(getAssets().open(asset),hash);
       FileOutputStream out=new FileOutputStream(archive)){
    byte[] b=new byte[65536];int n;
    while((n=in.read(b))!=-1)out.write(b,0,n);
   }
   StringBuilder digest=new StringBuilder(64);
   for(byte part:hash.digest())digest.append(Character.forDigit((part>>4)&15,16)).append(Character.forDigit(part&15,16));
   if(!expected.contentEquals(digest))throw new IOException("Повреждён архив "+asset);
   java.lang.Process p=new ProcessBuilder("/system/bin/tar","-xzf",archive.getAbsolutePath(),"-C",root.getAbsolutePath()).redirectErrorStream(true).start();
   try{
    ByteArrayOutputStream errors=new ByteArrayOutputStream();
    try(InputStream in=p.getInputStream()){
     byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1)if(errors.size()<8192)errors.write(b,0,n);
    }
    if(p.waitFor()!=0)throw new IOException("Распаковка "+asset+" не завершена: "+errors.toString("UTF-8"));
   }finally{p.destroy();}
  }finally{archive.delete();}
 }
 private String[] runtimeVersions() throws IOException {
  try(BufferedReader reader=new BufferedReader(new InputStreamReader(getAssets().open("eva-runtime.version"),"US-ASCII"))){
   String base=reader.readLine(),app=reader.readLine();
   if(base==null||!base.matches("[0-9a-f]{64}")||app==null||!app.matches("[0-9a-f]{64}"))
    throw new IOException("Отсутствует версия среды Евы");
   return new String[]{base,app};
  }
 }
 private void installPack(File root,String asset,String markerName,String version,String status) throws Exception {
  File marker=new File(root,markerName);
  boolean current=false;
  if(marker.isFile()){
   try(BufferedReader in=new BufferedReader(new FileReader(marker))){current=version.equals(in.readLine());}
  }
  if(current)return;
  if(!root.isDirectory()&&!root.mkdirs())throw new IOException("Не удалось создать каталог среды");
  report(status);
  if(!"eva-runtime.pack".equals(asset)||!ChatUiDelta.install(getAssets(),root,marker,version))unpack(asset,root,version);
  if("eva-runtime.pack".equals(asset)){
   try(InputStream replaced=getAssets().open("eva-replaced-portraits.tsv")){
    RuntimePortraits.removeReplaced(root,replaced);
   }catch(IOException e){android.util.Log.w("EvaRuntime","Could not reclaim all replaced portraits",e);}
  }
  File staged=new File(root,markerName+".tmp");
  try(Writer output=new FileWriter(staged)){output.write(version+"\n");}
  android.system.Os.rename(staged.getAbsolutePath(),marker.getAbsolutePath());
 }
 public static synchronized ProcessBuilder linuxCommand(android.content.Context context,String... command) throws IOException {
  File dir=context.getFilesDir(),root=new File(dir,"rootfs"),lib=new File(context.getApplicationInfo().nativeLibraryDir);
  for(String name:new String[]{"dev","proc","sys","sdcard","tmp"})new File(root,name).mkdirs();
  for(String[] pair:new String[][]{{"libtalloc.so.2","libtalloc.so"},{"p","libproot-loader.so"}}){
   File alias=new File(dir,pair[0]),target=new File(lib,pair[1]);
   if(alias.getCanonicalFile().equals(target.getCanonicalFile()))continue;
   File temp=new File(dir,pair[0]+".new."+android.os.Process.myPid());
   try{
    temp.delete();
    android.system.Os.symlink(target.getAbsolutePath(),temp.getAbsolutePath());
    android.system.Os.rename(temp.getAbsolutePath(),alias.getAbsolutePath());
   }catch(android.system.ErrnoException e){throw new IOException("Не удалось подготовить загрузчик Linux",e);}
  }
  java.util.List<String> args=new java.util.ArrayList<>(java.util.Arrays.asList(new File(lib,"libproot.so").getAbsolutePath(),"-0","-r",root.getAbsolutePath(),"-b","/dev:/dev","-b","/proc:/proc","-b","/sys:/sys","-b","/sdcard:/sdcard","-w","/root","/usr/bin/env","-i","HOME=/root","PATH=/usr/local/bin:/usr/bin:/bin","LANG=C.UTF-8","SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt","NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt","GIT_SSL_CAINFO=/etc/ssl/certs/ca-certificates.crt","ADB_SERVER_SOCKET=tcp:localhost:5038"));
  java.util.Collections.addAll(args,command);
  ProcessBuilder b=new ProcessBuilder(args);
  b.environment().put("LD_LIBRARY_PATH",dir.getAbsolutePath()+":"+lib.getAbsolutePath());
  b.environment().put("PROOT_TMP_DIR",context.getCacheDir().getAbsolutePath());
  return b;
 }
 private void startProcess(){try{
  File dir=getFilesDir(),root=new File(dir,"rootfs"),lib=new File(getApplicationInfo().nativeLibraryDir);
  String[] versions=runtimeVersions();
  installPack(root,"rootfs.pack",".eva-base-version",versions[0],"Подготавливаю среду…");
  installPack(root,"eva-runtime.pack",".eva-runtime-version",versions[1],"Подготавливаю Еву…");
  if(networkManager!=null){Network current=networkManager.getActiveNetwork();if(current!=null)syncDns(networkManager.getLinkProperties(current));}
  new File(root,"root/.codex/generated_images").mkdirs();
  ProcessBuilder b=linuxCommand(this,"/usr/bin/node","/root/codex-mobile/server.js");
  b.redirectError(new File(dir,"runtime-error.log"));process=b.start();
  try(BufferedReader in=new BufferedReader(new InputStreamReader(process.getInputStream(),"UTF-8"))){String line;while((line=in.readLine())!=null){if(line.equals("EVA_PET_WORK done")||line.equals("EVA_PET_WORK waiting")){boolean waiting=line.endsWith("waiting");handler.post(()->{if(pet!=null)pet.workNotice(waiting);});}else if(line.startsWith("EVA_READY ")){String ready=line.substring(10);if(ready.matches("^http://127\\.0\\.0\\.1:[0-9]{1,5}/#[0-9a-f]{48}$")){url=ready;report("Ева готова");}}}}
  url="";report("Среда остановлена. Откройте приложение заново.");
  }catch(Exception e){url="";if(process!=null)process.destroy();report("Ошибка запуска: "+e.getMessage());}}
 @Override public void onDestroy(){
  if(active==this)active=null;
  if(dnsChanges!=null){networkManager.unregisterNetworkCallback(dnsChanges);dnsChanges=null;}
  if(pet!=null)pet.destroy();if(process!=null)process.destroy();io.shutdownNow();handler.removeCallbacksAndMessages(null);super.onDestroy();
 }
}

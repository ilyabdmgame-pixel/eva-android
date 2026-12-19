package ru.eva.envtest;
import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.Context;
import android.provider.Settings;
import android.os.Handler;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.*;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import org.json.JSONObject;
import java.util.ArrayList;
import android.widget.*;
import android.graphics.Color;
import android.graphics.Rect;
import ru.eva.life.Home;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;

public final class MainActivity extends Activity implements CodexService.Listener {
  public static final String ROOM_CHAT="ru.eva.extra.ROOM_CHAT";
  private static final PetAppPolicy.ChatVisibility visibleChats=new PetAppPolicy.ChatVisibility();
  private volatile WebView web;
  private long chatRendererLostAt=-1;
  private static final int CHAT_SURFACE=ShellStatus.BACKGROUND;
  private String pendingPanel,lastInsets;
  private ShellStatus chatCover;
  private String welcomeText;
  private boolean assistantVoice=false,petChat=false,chatVisible=false,pendingPetPermission=false;
  private volatile boolean resumed;
  private final DiscussionCapture discussion=new DiscussionCapture();
  private boolean askingFiles;
  private volatile String screenTaskId;
  private boolean petComposerDetails;
  private Rect petAnchor;
  private CheckBox petFeature;
  private Button defaultHomeButton;
  private String petUi;
  private final ChatWindowPolicy.Picker<ValueCallback<Uri[]>> picker=new ChatWindowPolicy.Picker<>();
  private PermissionRequest pendingMic;
  private boolean askingMic;
  private SpeechRecognizer recognizer;
  private TextToSpeech nativeTts;
  private boolean nativeTtsReady=false;
  private volatile AndroidVoices nativeVoices=new AndroidVoices();
  private long voicesUpdatedAt=-1;
  private boolean returningFromVoiceSettings;
  private int ttsGeneration;
  private boolean nativeStartPending=false;
  private boolean wakeStartPending=false;
  private boolean editorActive=false;
  private int petImeHeight;
  private void updatePetIme(){
    if(!petComposer()||Build.VERSION.SDK_INT<30)return;
    int height=getWindowManager().getCurrentWindowMetrics().getWindowInsets()
        .getInsets(android.view.WindowInsets.Type.ime()).bottom;
    if(height==petImeHeight)return;
    petImeHeight=height;
    enableFullscreen();
  }
  private int pendingRoomChat;
  private String recognitionLanguage="ru-RU";
  private static final int MIC=103,PHOTO=106,PROTOTYPE=107,FILES=108;
  private CodexService service; private boolean bound, assistantPending, pageReady; private String loadedUrl="";
  private final android.content.ServiceConnection connection=new android.content.ServiceConnection(){
    public void onServiceConnected(android.content.ComponentName n,android.os.IBinder b){service=((CodexService.LocalBinder)b).get();service.attach(MainActivity.this);syncPet();}
    public void onServiceDisconnected(android.content.ComponentName n){lostService();}
    public void onBindingDied(android.content.ComponentName n){lostService();}
    public void onNullBinding(android.content.ComponentName n){lostService();}
    private void lostService(){
      service=null;
      if(!isFinishing()&&!isDestroyed())showWelcome("Связь со средой потеряна");
    }
  };
  public void changed(){if(service==null)return;if(!service.url.isEmpty()){if(!service.url.equals(loadedUrl)){loadedUrl=service.url;showWeb(loadedUrl);}}else showWelcome(service.status);}
  @Override public void onCreate(Bundle b){super.onCreate(b);ReceiveMaterial.recoverInterrupted(this);updateLaunchMode(getIntent());if(isAssist(getIntent()))EvaVoiceService.setChatActive(true);enableFullscreen();getWindow().getDecorView().getViewTreeObserver().addOnGlobalLayoutListener(this::updatePetIme);getWindow().setStatusBarColor(CHAT_SURFACE);
    getWindow().getDecorView().post(()->EvaDestinations.refreshShortcuts(this));
    setupNativeTts();assistantPending=isAssist(getIntent());startBackend();}
  private boolean isAssist(Intent i){return Intent.ACTION_ASSIST.equals(i.getAction())||Intent.ACTION_VOICE_COMMAND.equals(i.getAction());}
  private boolean petComposer(){return petChat&&petAnchor!=null;}
  static PetAppPolicy.Presentation petPresentation(){return visibleChats.presentation();}
  private void syncPet(){
    visibleChats.changeMode(this,petComposer());
    CodexService.refreshPet();
  }
  private void updateLaunchMode(Intent i){
    discussion.cancel();
    pendingPanel=EvaDestinations.panel(i);
    if(pendingPanel!=null){
      pendingRoomChat=0;
      i.removeExtra(ROOM_CHAT);
      i.setAction(Intent.ACTION_MAIN);
    }
    if(i.hasExtra(ROOM_CHAT)){
      pendingRoomChat=i.getBooleanExtra(ROOM_CHAT,false)?2:1;
      i.removeExtra(ROOM_CHAT);
    }
    String nextTask=i.getStringExtra(PetScreenTask.EXTRA);
    if(screenTaskId!=null&&!screenTaskId.equals(nextTask))PetScreenTask.release(screenTaskId);
    screenTaskId=nextTask;
    boolean assistant=isAssist(i);
    petChat=PetOverlay.OPEN_CHAT.equals(i.getAction());
    petAnchor=petChat?i.getParcelableExtra(PetOverlay.COMPOSER_ANCHOR):null;
    petImeHeight=0;
    petComposerDetails=petComposer();
    assistantVoice=assistant;
    assistantPending=assistant;
  }
  private boolean usesSmallComposer(){return petComposer()||assistantVoice;}
  private void placePetComposer(android.view.WindowManager.LayoutParams lp,android.util.DisplayMetrics dm){
    int gap=Math.round(8*dm.density);
    Rect area=new Rect(0,0,dm.widthPixels,dm.heightPixels);
    int width=area.width(),height=area.height();
    if(Build.VERSION.SDK_INT>=30){
      android.view.WindowMetrics metrics=getWindowManager().getCurrentWindowMetrics();
      area.set(metrics.getBounds());
      area.offsetTo(0,0);
      width=area.width();height=area.height();
      android.graphics.Insets insets=metrics.getWindowInsets().getInsetsIgnoringVisibility(
          android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout());
      area.set(area.left+insets.left,area.top+insets.top,area.right-insets.right,area.bottom-insets.bottom);
    }
    if(petComposer()){
      // WindowMetrics reports IME insets in activity coordinates, independently
      // of the size and position we assign to this panel.
      ChatWindowPolicy.Panel panel=ChatWindowPolicy.panel(width,height,area.left,area.top,
          width-area.right,height-area.bottom,petImeHeight,dm.density);
      lp.width=panel.width;lp.height=panel.height;
      lp.gravity=android.view.Gravity.TOP|android.view.Gravity.CENTER_HORIZONTAL;
      lp.x=(area.left+area.right-width)/2;lp.y=panel.y;
      return;
    }
    lp.width=Math.max(1,Math.min(area.width()-2*gap,Math.round(338*dm.density)));
    int heightLimit=editorActive?Math.round(area.height()*.4f):area.height()-2*gap;
    lp.height=Math.max(1,Math.min(heightLimit,Math.round((petComposerDetails?320:112)*dm.density)));
    lp.gravity=android.view.Gravity.TOP|android.view.Gravity.LEFT;
    int center=petAnchor==null?area.centerX():petAnchor.centerX();
    int left=center-lp.width/2-area.left;
    lp.x=area.left+Math.max(gap,Math.min(area.width()-lp.width-gap,left));
    int ideal=area.height()-lp.height-gap;
    if(petAnchor!=null){
      int below=petAnchor.bottom-area.top+gap,above=petAnchor.top-area.top-lp.height-gap;
      ideal=below+lp.height<=area.height()-gap?below:above;
    }
    if(editorActive)ideal=gap;
    lp.y=area.top+Math.max(gap,Math.min(area.height()-lp.height-gap,ideal));
  }
  private void updateChatInsets(){
    if(web==null||!pageReady||assistantVoice||petChat||web.getWidth()<=0)return;
    android.view.WindowInsets insets=web.getRootWindowInsets();
    if(insets==null)return;
    float density=getResources().getDisplayMetrics().density;
    int[] at=new int[2];web.getLocationInWindow(at);
    int left=0,top=0,right=0,bottom=0,header=0,leftTrack=web.getWidth()/2;
    if(Build.VERSION.SDK_INT>=28&&insets.getDisplayCutout()!=null){
      android.view.DisplayCutout cut=insets.getDisplayCutout();
      top=Math.max(0,cut.getSafeInsetTop()-at[1]);bottom=cut.getSafeInsetBottom();
      left=Math.max(0,cut.getSafeInsetLeft()-at[0]);right=cut.getSafeInsetRight();
      for(Rect hole:cut.getBoundingRects()){
        if(hole.top>at[1]+66*density||hole.bottom<=at[1])continue;
        // Put both control clusters below any off-centre cutout or unusually wide notch.
        if(hole.left-at[0]<148*density||web.getWidth()-hole.right+at[0]<152*density)
          header=Math.max(header,hole.bottom-at[1]);
        else leftTrack=Math.min(leftTrack,hole.left-at[0]-Math.round(4*density));
      }
    }
    if(Build.VERSION.SDK_INT>=31){
      for(int position=0;position<4;position++){
        android.view.RoundedCorner corner=insets.getRoundedCorner(position);
        if(corner==null)continue;
        int pad=(int)Math.ceil(corner.getRadius()*(1-Math.sqrt(.5)));
        if(position<2)top=Math.max(top,pad);else bottom=Math.max(bottom,pad);
        if(position==0||position==3)left=Math.max(left,pad);else right=Math.max(right,pad);
      }
    }
    if(Build.VERSION.SDK_INT>=30){
      android.graphics.Insets bars=insets.getInsets(android.view.WindowInsets.Type.navigationBars());
      int width=getWindow().getDecorView().getWidth(),height=getWindow().getDecorView().getHeight();
      bottom=Math.max(bottom,bars.bottom-Math.max(0,height-web.getHeight()-at[1]));
      left=Math.max(left,bars.left-at[0]);
      right=Math.max(right,bars.right-Math.max(0,width-web.getWidth()-at[0]));
    }
    String[] edges={"top","right","bottom","left","header-inset","left-track"};
    int[] values={top,right,bottom,left,header,leftTrack};
    StringBuilder code=new StringBuilder();
    for(int i=0;i<edges.length;i++){
      code.append("document.documentElement.style.setProperty('--chat-").append(edges[i])
        .append("','").append((int)Math.ceil(values[i]/density)).append("px');");
    }
    String js=code.toString();
    if(!js.equals(lastInsets)){lastInsets=js;web.evaluateJavascript(js,null);}
  }
  private void enableFullscreen(){
    int surface=petChat||assistantVoice?Color.TRANSPARENT:CHAT_SURFACE;
    if(web!=null)web.setBackgroundColor(surface);
    if(petChat||assistantVoice){
      android.util.DisplayMetrics dm=getResources().getDisplayMetrics();
      android.view.WindowManager.LayoutParams lp=getWindow().getAttributes();
      if(usesSmallComposer()){
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL);
        getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);
        placePetComposer(lp,dm);
      }else{
        getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL);
        lp.gravity=android.view.Gravity.BOTTOM|android.view.Gravity.CENTER_HORIZONTAL;
        lp.width=Math.max(1,Math.min(dm.widthPixels-Math.round(20*dm.density),Math.round(440*dm.density)));
        lp.height=Math.max(1,Math.min((int)(dm.heightPixels*(editorActive?.82f:.56f)),
            Math.round((editorActive?720:490)*dm.density)));
        lp.x=0;lp.y=Math.round(10*dm.density);
      }
      getWindow().setAttributes(lp);
      getWindow().getDecorView().setSystemUiVisibility(0);
      getWindow().setSoftInputMode(petComposer()&&Build.VERSION.SDK_INT>=30
          ?android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING
          :android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
      return;
    }
    getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL);
    android.view.WindowManager.LayoutParams full=getWindow().getAttributes();
    full.gravity=android.view.Gravity.FILL;
    full.x=full.y=0;
    full.width=full.height=ViewGroup.LayoutParams.MATCH_PARENT;
    getWindow().setAttributes(full);
    // The compact pet window uses ADJUST_NOTHING. Always leave that mode when expanding.
    getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    getWindow().getDecorView().setSystemUiVisibility(editorActive?
        android.view.View.SYSTEM_UI_FLAG_VISIBLE:android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
        |android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE|android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
  }
  @Override public void onWindowFocusChanged(boolean hasFocus){super.onWindowFocusChanged(hasFocus);if(hasFocus&&!editorActive)enableFullscreen();}
  @Override public void onConfigurationChanged(android.content.res.Configuration configuration){
    super.onConfigurationChanged(configuration);
    enableFullscreen();
  }
  @Override protected void onNewIntent(Intent i){
    super.onNewIntent(i);
    if(chatVisible&&petComposer()&&PetOverlay.OPEN_CHAT.equals(i.getAction())&&i.hasExtra(PetOverlay.COMPOSER_ANCHOR)){
      closePetChat();return;
    }
    if(assistantVoice&&!isAssist(i)&&web!=null)web.evaluateJavascript("window.evaStopAssistant?.()",null);
    if(phoneAccess!=null){
      phoneReply(phoneAccess.id,null,"Окно чата изменилось. Повтори команду");
      phoneAccess=null;
    }
    setIntent(i);updateLaunchMode(i);
    if(usesSmallComposer()){
      editorActive=false;
      if(web!=null)web.evaluateJavascript("if(document.activeElement?.matches('input,textarea'))document.activeElement.blur()",null);
    }
    EvaVoiceService.setChatActive(isAssist(i));enableFullscreen();
    syncPet();if(service!=null)changed();startAssistantIfReady();
  }
  private void startAssistantIfReady(){
    if(!pageReady||web==null)return;
    boolean themed=petChat||assistantVoice;
    web.evaluateJavascript("document.documentElement.classList.toggle('eva-pet-root',"+themed+
        ");document.body.classList.toggle('eva-pet-chat',"+themed+
        ");document.body.classList.toggle('eva-voice-session',"+assistantVoice+
        ");document.body.classList.toggle('eva-pet-compose',"+usesSmallComposer()+
        ");document.body.classList.toggle('eva-pet-compose-details',"+(usesSmallComposer()&&petComposerDetails)+
        ");window.evaPetComposer?.("+usesSmallComposer()+", "+themed+");window.evaPetWorkCards?.("+petChat+")",null);
    web.evaluateJavascript("window.evaRefreshMaterials?.()",null);
    if(!themed){
      updateChatInsets();
      if(pendingPanel!=null){
        String key=pendingPanel;pendingPanel=null;
        web.evaluateJavascript("window.evaOpenPanel?.("+JSONObject.quote(key)+")",null);
      }
    }
    if(assistantPending){assistantPending=false;web.evaluateJavascript("window.evaStartAssistant?.()",null);}
    if(pendingRoomChat!=0){
      web.evaluateJavascript("window.evaOpenRoomChat?.("+(pendingRoomChat==2)+")",null);
      pendingRoomChat=0;
    }
  }
  private void startBackend(){
    if(bound&&service!=null){changed();return;}
    if(bound){unbindService(connection);bound=false;}
    showWelcome("Запускаю Еву…");
    Intent launch=new Intent(this,CodexService.class);
    try{
      startService(launch);
      bound=bindService(launch,connection,BIND_AUTO_CREATE);
      if(!bound)showWelcome("Связь со средой потеряна");
    }catch(SecurityException|IllegalStateException unavailable){
      showWelcome("Ошибка запуска: Android не дал запустить службу Евы.");
    }
  }
  private void showWelcome(String explanation){
    if(explanation.equals(welcomeText))return;
    discardChatView();
    loadedUrl="";
    welcomeText=explanation;
    boolean stopped=explanation.startsWith("Ошибка запуска:")||explanation.startsWith("Среда остановлена")||
        explanation.startsWith("Связь со средой потеряна");
    ShellStatus status=new ShellStatus(this,"Ева",explanation,!stopped);
    if(stopped)status.action("Запустить заново",v->{
      if(service!=null){service.retry();showWelcome("Запускаю Еву…");}
      else startBackend();
    });
    setContentView(status);
  }
  private void discardChatView(){discardChatView(false);}
  private void discardChatView(boolean rendererGone){
    discussion.cancel();
    pageReady=false;chatCover=null;lastInsets=null;welcomeText=null;
    if(web==null)return;
    WebView old=web;web=null;
    ValueCallback<Uri[]> file=picker.cancel();
    PermissionRequest mic=pendingMic;
    pendingMic=null;
    if(!rendererGone){
      if(file!=null)file.onReceiveValue(null);
      if(mic!=null)mic.deny();
    }
    phoneAccess=null;
    photoRequest=null;
    prototypeOwner=null;
    contacts.cancel();
    nativeStartPending=false;
    releaseRecognizer();
    editorActive=false;
    if(old.getParent() instanceof ViewGroup)((ViewGroup)old.getParent()).removeView(old);
    old.destroy();
  }
  private void chatRetryButton(ShellStatus box,String url){
    box.action("Повторить",v->showWeb(url));
  }
  private void chatFailure(String url,String message){
    discardChatView();loadedUrl=url;
    ShellStatus box=new ShellStatus(this,"Ева",message,false);
    chatRetryButton(box,url);setContentView(box);
  }
  private void showWeb(String url){
    discardChatView();loadedUrl=url;
    try{web=new WebView(this);}catch(RuntimeException unavailable){
      chatFailure(url,"Android WebView недоступен. Включи или обнови системный WebView и открой чат снова.");return;
    }
    web.setBackgroundColor(petChat||assistantVoice?Color.TRANSPARENT:CHAT_SURFACE);
    web.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->updateChatInsets());
    web.setOnApplyWindowInsetsListener((v,insets)->{
      v.post(this::updateChatInsets);
      return v.onApplyWindowInsets(insets);
    });
    boolean[] retried={false},failed={false};
    final int chatPort=Uri.parse(url).getPort();
    WebSettings settings=web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setDomStorageEnabled(true);
    WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags&android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE)!=0);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(true);
    web.addJavascriptInterface(new NativeVoiceBridge(),"NativeVoice");
    web.addJavascriptInterface(new EvaBridge(),"EvaApp");
    web.addJavascriptInterface(new NativePhoneBridge(),"NativePhone");
    web.setWebViewClient(new WebViewClient(){
  @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){
    Uri target=request.getUrl();
    ChatWindowPolicy.Route route=linkRoute(chatPort,target,request.isForMainFrame());
    // Android never calls shouldOverrideUrlLoading for POST. Keep the native
    // bridge attached only to the local UI even for top-level form navigation.
    if(request.isForMainFrame()&&!ChatWindowPolicy.document(route,request.getMethod(),target.getEncodedPath())){
      v.post(()->{if(v==web)chatFailure(url,"Вместо чата открылась другая страница. Вернись в Еву.");});
      return new WebResourceResponse("text/plain","UTF-8",403,"Forbidden",java.util.Collections.emptyMap(),
          new java.io.ByteArrayInputStream(new byte[0]));
    }
    if(route==ChatWindowPolicy.Route.CHAT){
      String asset=null;
      String path=target.getPath();
      if("/eva-composer.css".equals(path)||"/art/theme-icons.png".equals(path)){
        String shared="/eva-composer.css".equals(path)?"home/composer.css":"home/art/theme-icons.png";
        try{return new WebResourceResponse(shared.endsWith(".css")?"text/css":"image/png",
            shared.endsWith(".css")?"UTF-8":null,getAssets().open(shared));}
        catch(java.io.IOException error){android.util.Log.w("EvaPet","Missing shared composer asset",error);}
      }
      if("/eva-pet-ui.css".equals(path))asset="ui.css";
      else if("/eva-pet-game/ball.png".equals(path))asset="play_ball.png";
      else if("/eva-pet-game/camera.png".equals(path))asset="play_camera.png";
      else if("/eva-pet-game/plane.png".equals(path))asset="play_plane.png";
      if(asset!=null){
        boolean css=asset.endsWith(".css");
        try{return new WebResourceResponse(css?"text/css":"image/png",css?"UTF-8":null,getAssets().open("eva-pet/"+asset));}
        catch(java.io.IOException error){android.util.Log.w("EvaPet","Missing mini-chat asset "+asset,error);}
      }
    }
    return super.shouldInterceptRequest(v,request);
  }
  @Override public boolean onRenderProcessGone(WebView lost,RenderProcessGoneDetail detail){
    if(lost!=web)return true;
    discardChatView(true);
    long now=android.os.SystemClock.elapsedRealtime();
    boolean rapid=chatRendererLostAt>=0&&now-chatRendererLostAt<10000;chatRendererLostAt=now;
    if(resumed&&!rapid)showWeb(url);
    else if(rapid)chatFailure(url,"Android остановил окно чата. Переписка сохранена.");
    else showWelcome("Открываю чат…");
    return true;
  }
  @Override public void onPageStarted(WebView v,String target,android.graphics.Bitmap icon){
    super.onPageStarted(v,target,icon);
    if(v==web){
      Uri page=Uri.parse(target);
      if(!ChatWindowPolicy.document(linkRoute(chatPort,page,true),"GET",page.getEncodedPath())){
        v.stopLoading();
        chatFailure(url,"Вместо чата открылась другая страница. Открой чат заново.");
        return;
      }
      pageReady=false;
      failed[0]=false;
      discussion.cancel();
    }
  }
  @Override public void onPageFinished(WebView v,String loaded){
    super.onPageFinished(v,loaded);
    if(v!=web||failed[0]||!sameLocalOrigin(url,loaded))return;
    v.evaluateJavascript("typeof window.evaOpenRoomChat==='function'",usable->{
      if(v!=web)return;
      if(!"true".equals(usable)){chatFailure(url,"Чат не загрузился. Проверь обновление Android WebView и повтори.");return;}
      pageReady=true;installPetUi();startAssistantIfReady();
      v.postVisualStateCallback(1,new WebView.VisualStateCallback(){
        @Override public void onComplete(long requestId){
          if(v!=web||chatCover==null)return;
          if(chatCover.getParent() instanceof ViewGroup)((ViewGroup)chatCover.getParent()).removeView(chatCover);
          chatCover=null;
        }
      });
    });
  }
  @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){
    return v!=web||routeChatLink(url,request.getUrl(),request.isForMainFrame());
  }
  @Override public boolean shouldOverrideUrlLoading(WebView v,String target){
    return v!=web||routeChatLink(url,Uri.parse(target),true);
  }
  @Override public void onReceivedError(WebView v,WebResourceRequest request,WebResourceError error){if(v!=web||!request.isForMainFrame())return;failed[0]=true;
    if(!retried[0]){retried[0]=true;v.postDelayed(()->{if(v==web&&!pageReady)v.loadUrl(url);},600);}
    else chatFailure(url,"Страница чата не отвечает. Попробуй открыть её ещё раз.");}});
  WebView ownerView=web;
  web.setWebChromeClient(new WebChromeClient(){
    @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
      if(view!=web||picker.busy()||isFinishing()){
        callback.onReceiveValue(null);
        return true;
      }
      boolean multiple=params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE;
      int request=picker.begin(callback,multiple);
      Intent choose=EvaDocumentPicker.intent(params.getAcceptTypes(),multiple);
      try{startActivityForResult(choose,request);}
      catch(android.content.ActivityNotFoundException missing){
        try{choose.setAction(Intent.ACTION_GET_CONTENT);startActivityForResult(choose,request);}
        catch(android.content.ActivityNotFoundException|SecurityException unavailable){pickerFailed(request);}
      }catch(SecurityException denied){pickerFailed(request);}
      return true;
    }

    @Override public void onPermissionRequest(PermissionRequest request){
      if(ownerView!=web||request.getOrigin()==null||!sameLocalOrigin(url,request.getOrigin().toString())||
          !java.util.Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)||
          pendingMic!=null){
        request.deny();
        return;
      }
      if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED){
        request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
      }else{
        pendingMic=request;
        askForMicrophone();
      }
    }

    @Override public void onPermissionRequestCanceled(PermissionRequest request){
      if(request==pendingMic)pendingMic=null;
    }
  });
    FrameLayout content=new FrameLayout(this);content.addView(web,new FrameLayout.LayoutParams(-1,-1));
    chatCover=new ShellStatus(this,null,"Открываю чат…",true);content.addView(chatCover,new FrameLayout.LayoutParams(-1,-1));
    ShellStatus owner=chatCover;owner.postDelayed(()->{if(chatCover==owner)chatRetryButton(owner,url);},10000);
    setContentView(content);web.loadUrl(url);
  }
  private void pickerFailed(int request){
    ValueCallback<Uri[]> callback=picker.take(request);
    if(callback==null)return;
    callback.onReceiveValue(null);
    Toast.makeText(this,"Не удалось открыть выбор файлов",Toast.LENGTH_SHORT).show();
  }

  private void askForMicrophone(){
    if(askingMic)return;
    if(askingFiles||phoneAccess!=null){finishMicRequest(false);return;}
    askingMic=true;
    try{requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},MIC);}
    catch(RuntimeException unavailable){finishMicRequest(false);}
  }

  private void finishMicRequest(boolean allowed){
    askingMic=false;
    PermissionRequest request=pendingMic;
    pendingMic=null;
    if(wakeStartPending){
      wakeStartPending=false;
      if(allowed)EvaVoiceService.setEnabled(this,true);
      else getSharedPreferences("eva_wake",0).edit().putString("status","Нет разрешения на микрофон").apply();
    }
    if(request!=null){
      if(allowed)request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
      else request.deny();
    }
    if(nativeStartPending){
      nativeStartPending=false;
      if(allowed)startNativeRecognition();else sendRecognitionFinish("not-allowed");
    }
  }

  @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] results){
    super.onRequestPermissionsResult(request,permissions,results);
    boolean allowed=results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED;
    if(request==phonePermissionCode){
      PhoneRequest pending=phoneAccess;
      phoneAccess=null;
      if(pending==null||isFinishing()||isDestroyed())return;
      String expected=phonePermission(pending.action);
      if(allowed&&expected!=null&&permissions.length==1&&expected.equals(permissions[0])&&
          checkSelfPermission(expected)==PackageManager.PERMISSION_GRANTED)performPhone(pending);
      else phoneReply(pending.id,null,"Android не предоставил разрешение");
    }else if(request==MIC)finishMicRequest(allowed&&!isFinishing()&&!isDestroyed()&&
        permissions.length==1&&Manifest.permission.RECORD_AUDIO.equals(permissions[0])&&
        checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED);
    else if(request==FILES){
      askingFiles=false;
      boolean granted=checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)==PackageManager.PERMISSION_GRANTED;
      Toast.makeText(this,granted?"Доступ к файлам разрешён":"Android не предоставил доступ к файлам",Toast.LENGTH_SHORT).show();
    }
  }
  @Override protected void onActivityResult(int request,int result,Intent data){
    super.onActivityResult(request,result,data);
    if(request==PROTOTYPE){
      WebView owner=prototypeOwner;
      prototypeOwner=null;
      if(owner!=null&&owner==web&&result==RESULT_OK&&data!=null){
        int index=data.getIntExtra("index",-1);
        if(index==0||index==1)runJs(owner,"window.evaSelectedVersion?.("+index+")");
      }
      return;
    }
    if(request==PHOTO){
      PhoneRequest pending=photoRequest;
      photoRequest=null;
      if(pending==null||pending.remaining(android.os.SystemClock.elapsedRealtime())==0)return;
      if(result!=RESULT_OK||data==null){phoneReply(pending.id,null,"Снимок отменён или не получен");return;}
      try{
        Bundle extras=data.getExtras();
        Object image=extras==null?null:extras.get("data");
        if(!(image instanceof android.graphics.Bitmap)){
          phoneReply(pending.id,null,"Приложение камеры не вернуло снимок");
          return;
        }
        WebView owner=web;
        java.util.concurrent.ForkJoinPool.commonPool().execute(()->encodePhoto(owner,pending,(android.graphics.Bitmap)image));
      }catch(RuntimeException malformed){phoneReply(pending.id,null,"Не удалось прочитать снимок");}
      return;
    }
    boolean multiple=picker.multiple();
    ValueCallback<Uri[]> callback=picker.take(request);
    if(callback==null)return;
    Uri[] selection=null;
    if(result==RESULT_OK){
      try{selection=EvaDocumentPicker.result(data,multiple);}
      catch(RuntimeException malformed){android.util.Log.w("EvaFiles","Invalid document provider result");}
      if(selection==null)Toast.makeText(this,"Не удалось прочитать выбранные файлы",Toast.LENGTH_SHORT).show();
    }
    callback.onReceiveValue(selection);
  }
  private void encodePhoto(WebView owner,PhoneRequest request,android.graphics.Bitmap image){
    if(owner!=web||request.remaining(android.os.SystemClock.elapsedRealtime())==0)return;
    String payload;
    try{
      ByteArrayOutputStream bytes=new ByteArrayOutputStream();
      if(!image.compress(android.graphics.Bitmap.CompressFormat.JPEG,90,bytes)||bytes.size()<100||bytes.size()>3000000){
        phoneReply(owner,request.id,null,"Не удалось подготовить снимок");
        return;
      }
      payload=Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP);
    }catch(RuntimeException failed){
      phoneReply(owner,request.id,null,"Не удалось сохранить снимок");
      return;
    }
    if(request.remaining(android.os.SystemClock.elapsedRealtime())>0)phoneReply(owner,request.id,payload,null);
  }

  private void runJs(String js){runJs(web,js);}
  private void runJs(WebView target,String js){
    if(target!=null&&target==web)target.post(()->{if(target==web&&!isDestroyed())target.evaluateJavascript(js,null);});
  }
  private void sendRecognitionResult(Bundle results,boolean finalResult){if(results==null)return;ArrayList<String> lines=results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);if(lines!=null&&!lines.isEmpty())runJs("window.__nativeRecognitionResult&&window.__nativeRecognitionResult("+JSONObject.quote(lines.get(0))+","+(finalResult?"true":"false")+")");}
  private void sendRecognitionFinish(String error){runJs("window.__nativeRecognitionFinish&&window.__nativeRecognitionFinish("+(error==null?"null":JSONObject.quote(error))+")");}
  private void setupNativeTts(){
    final int generation=++ttsGeneration;
    nativeTtsReady=false;
    nativeVoices=new AndroidVoices();
    voicesUpdatedAt=-1;
    Handler main=new Handler(android.os.Looper.getMainLooper());
    try{
      // Some engines report initialization failure from the constructor itself.
      nativeTts=new TextToSpeech(this,status->main.post(()->ttsReady(generation,status)));
    }catch(RuntimeException unavailable){
      nativeTts=null;
      android.util.Log.w("EvaVoice","Android speech engine unavailable");
    }
  }

  private void ttsReady(int generation,int status){
    if(generation!=ttsGeneration||nativeTts==null||isDestroyed())return;
    nativeTtsReady=status==TextToSpeech.SUCCESS;
    if(!nativeTtsReady)return;
    refreshVoices();
    nativeTts.setOnUtteranceProgressListener(new UtteranceProgressListener(){
      @Override public void onStart(String id){runJs("window.__nativeSpeechStart?.("+JSONObject.quote(id)+")");}
      @Override public void onRangeStart(String id,int start,int end,int frame){
        runJs("window.__nativeSpeechRange?.("+JSONObject.quote(id)+","+start+","+end+")");
      }
      @Override public void onDone(String id){runJs("window.__nativeSpeechFinish?.("+JSONObject.quote(id)+",null)");}
      @Override public void onError(String id){runJs("window.__nativeSpeechFinish?.("+JSONObject.quote(id)+",'synthesis-failed')");}
    });
  }

  private void refreshVoices(){
    long now=android.os.SystemClock.elapsedRealtime();
    // Returning from each file chooser or permission sheet used to rebuild every
    // voice ID and reset the chosen voice, even within the same few seconds.
    if(voicesUpdatedAt>=0&&now-voicesUpdatedAt<10000)return;
    try{
      AndroidVoices catalog=new AndroidVoices();
      catalog.refresh(nativeTts);
      boolean changed=voicesUpdatedAt<0||!nativeVoices.json().equals(catalog.json());
      voicesUpdatedAt=now;
      if(!changed)return;
      nativeVoices=catalog;
      runJs("window.__nativeVoicesChanged?.()");
    }catch(RuntimeException unavailable){
      android.util.Log.w("EvaVoice","Could not refresh Android voices");
    }
  }

  private void resumeVoices(){
    boolean settings=returningFromVoiceSettings;
    returningFromVoiceSettings=false;
    try{
      if(!nativeTtsReady||nativeTts==null){
        if(settings){
          if(nativeTts!=null)nativeTts.shutdown();
          setupNativeTts();
        }
        return;
      }
      if(nativeVoices.engineChanged(nativeTts)){nativeTts.shutdown();setupNativeTts();}
      else refreshVoices();
    }catch(RuntimeException unavailable){
      android.util.Log.w("EvaVoice","Could not check Android speech engine");
    }
  }
  private void releaseRecognizer(){
    SpeechRecognizer active=recognizer;
    recognizer=null;
    if(active!=null)active.destroy();
  }

  private void startNativeRecognition(){
    releaseRecognizer();
    if(!SpeechRecognizer.isRecognitionAvailable(this)){sendRecognitionFinish("service-not-allowed");return;}
    try{
      SpeechRecognizer active=ChatSpeechRecognizer.create(this);
      recognizer=active;
      active.setRecognitionListener(new RecognitionListener(){
        public void onReadyForSpeech(Bundle x){}
        public void onBeginningOfSpeech(){}
        public void onRmsChanged(float x){}
        public void onBufferReceived(byte[] x){}
        public void onEndOfSpeech(){}
        public void onEvent(int x,Bundle y){}
        public void onPartialResults(Bundle x){if(recognizer==active)sendRecognitionResult(x,false);}
        public void onResults(Bundle x){
          if(recognizer!=active)return;
          sendRecognitionResult(x,true);
          sendRecognitionFinish(null);
          releaseRecognizer();
        }
        public void onError(int error){
          if(recognizer!=active)return;
          String reason=error==SpeechRecognizer.ERROR_NO_MATCH||error==SpeechRecognizer.ERROR_SPEECH_TIMEOUT?
              "no-speech":error==SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS?"not-allowed":
              error==SpeechRecognizer.ERROR_CLIENT?"aborted":"network";
          sendRecognitionFinish(reason);
          releaseRecognizer();
        }
      });
      Intent intent=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
      intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
      intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE,recognitionLanguage);
      intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,true);
      active.startListening(intent);
    }catch(RuntimeException unavailable){
      releaseRecognizer();
      sendRecognitionFinish(unavailable instanceof SecurityException?"not-allowed":"service-not-allowed");
    }
  }
  private PhoneRequest phoneAccess;
  private int phonePermissionCode=999;
  private final PhoneContacts contacts=new PhoneContacts();
  private PhoneRequest photoRequest;
  private WebView prototypeOwner;
  private static String lastScreenshotRequest;

  private void phoneReply(String id,Object value,String error){phoneReply(web,id,value,error);}
  private void phoneReply(WebView owner,String id,Object value,String error){
    if(owner==null||owner!=web)return;
    try{
      JSONObject result=new JSONObject();
      if(error!=null)result.put("error",error);else result.put("result",value);
      runJs(owner,"window.__phoneResult&&window.__phoneResult("+JSONObject.quote(id)+","+JSONObject.quote(result.toString())+")");
    }catch(org.json.JSONException failed){
      android.util.Log.w("EvaPhone","Could not serialize Android result");
    }
  }

  private static String phonePermission(String action){
    if("contacts".equals(action))return Manifest.permission.READ_CONTACTS;
    if("call".equals(action))return Manifest.permission.CALL_PHONE;
    if("torch".equals(action)||"photo".equals(action))return Manifest.permission.CAMERA;
    return null;
  }

  public final class NativePhoneBridge {
    private final WebView owner=web;
    @JavascriptInterface public void accessibilitySettings(){runOnUiThread(()->{
      if(owner==web)SystemSettings.accessibility(MainActivity.this);
    });}
    @JavascriptInterface public void run(String id,String action,String args){runUntil(id,action,args,null);}
    @JavascriptInterface public void runUntil(String id,String action,String args,String expiresAt){
      PhoneRequest request=new PhoneRequest(id,action,args,expiresAt,System.currentTimeMillis(),android.os.SystemClock.elapsedRealtime());
      runOnUiThread(()->{
        if(owner!=web||isFinishing()||isDestroyed())return;
        if(request.remaining(android.os.SystemClock.elapsedRealtime())==0){phoneReply(id,null,PhoneRequest.EXPIRED);return;}
        if(phoneAccess!=null){phoneReply(id,null,"Другое действие с телефоном ещё выполняется");return;}
        String permission=phonePermission(action);
        if(permission!=null&&checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED){
          if(askingMic||askingFiles){phoneReply(id,null,"Сначала ответь на запрос разрешения Android");return;}
          phoneAccess=request;
          phonePermissionCode=phonePermissionCode>=3999?1000:phonePermissionCode+1;
          try{requestPermissions(new String[]{permission},phonePermissionCode);}
          catch(RuntimeException unavailable){
            phoneAccess=null;
            phoneReply(id,null,"Не удалось запросить разрешение Android");
          }
          return;
        }
        performPhone(request);
      });
    }
  }
  private void performPhone(PhoneRequest request){
    String id=request.id,action=request.action;
    if(request.remaining(android.os.SystemClock.elapsedRealtime())==0){phoneReply(id,null,PhoneRequest.EXPIRED);return;}
    try{org.json.JSONArray a=new org.json.JSONArray(request.args);Object result;
    if("photo".equals(action)){
      String side=a.length()>0?a.getString(0):"back";
      if(!side.equals("back")&&!side.equals("front"))throw new Exception("Укажите back или front");
      if(photoRequest!=null)throw new Exception("Камера уже открыта");
      Intent camera=new Intent("android.media.action.IMAGE_CAPTURE");
      camera.putExtra("android.intent.extras.CAMERA_FACING",side.equals("front")?1:0);
      camera.putExtra("android.intent.extra.USE_FRONT_CAMERA",side.equals("front"));
      photoRequest=request;
      try{startActivityForResult(camera,PHOTO);}catch(Exception failed){photoRequest=null;throw failed;}
      return;
    }
    else if("battery".equals(action)){Intent b=registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));if(b==null)throw new Exception("Нет данных батареи");int level=b.getIntExtra("level",-1),scale=b.getIntExtra("scale",-1);JSONObject v=new JSONObject();v.put("percentage",scale>0?Math.round(level*100.0/scale):-1);v.put("charging",b.getIntExtra("plugged",0)!=0);result=v;}
    else if("clipboard".equals(action)){android.content.ClipboardManager cb=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);android.content.ClipData data=cb.getPrimaryClip();result=data!=null&&data.getItemCount()>0?String.valueOf(data.getItemAt(0).coerceToText(MainActivity.this)):"";}
    else if("cameras".equals(action)){android.hardware.camera2.CameraManager mgr=(android.hardware.camera2.CameraManager)getSystemService(CAMERA_SERVICE);org.json.JSONArray cameras=new org.json.JSONArray();for(String camera:mgr.getCameraIdList()){android.hardware.camera2.CameraCharacteristics chars=mgr.getCameraCharacteristics(camera);Integer face=chars.get(android.hardware.camera2.CameraCharacteristics.LENS_FACING);JSONObject item=new JSONObject();item.put("id",camera);item.put("facing",face!=null&&face==android.hardware.camera2.CameraCharacteristics.LENS_FACING_FRONT?"front":"back");cameras.put(item);}result=cameras;}
    else if("open-app".equals(action)){String pkg=a.getString(0);if(!pkg.matches("[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z][a-zA-Z0-9_]*)+"))throw new Exception("Укажите точное имя пакета приложения");Intent launch=getPackageManager().getLaunchIntentForPackage(pkg);if(launch==null)throw new Exception("Приложение не найдено или его нельзя открыть");startActivity(launch);result="Запрос на открытие приложения передан Android.";}
    else if("accessibility-settings".equals(action)){if(!SystemSettings.accessibility(this))throw new Exception("Настройки Android недоступны");result="Открыты настройки Android. Найди Еву в разделе специальных возможностей.";}
    else if("accessibility-status".equals(action)){result=EvaAccessibility.status(this);}
    else if("screenshot".equals(action)){
      if(a.length()!=0)throw new IllegalArgumentException("Снимок экрана не принимает параметры");
      if(id.equals(lastScreenshotRequest))return;
      lastScreenshotRequest=id;
      WebView owner=web;
      EvaAccessibility.screenshot(this,(image,error)->{
        if(request.remaining(android.os.SystemClock.elapsedRealtime())>0)phoneReply(owner,id,image,error);
      });
      return;
    }
    else if("screen".equals(action)){result=EvaAccessibility.screen(this);}
    else if("click".equals(action)){result=EvaAccessibility.click(this,a.getString(0));}
    else if("open-url".equals(action)){
      Uri link=Uri.parse(a.getString(0));
      if(ChatWindowPolicy.link(link.getScheme(),link.getHost(),link.getPort(),-1,link.getUserInfo()!=null,true)
          !=ChatWindowPolicy.Route.BROWSER)throw new Exception("Укажи полную ссылку http или https");
      startActivity(new Intent(Intent.ACTION_VIEW,link.normalizeScheme()).addCategory(Intent.CATEGORY_BROWSABLE));
      result="Запрос на открытие ссылки передан Android.";
    }
    else if("contacts".equals(action)){
      String query=a.length()>0?a.getString(0).trim():"";
      if(query.isEmpty())throw new Exception("Укажите имя");
      contacts.search(getApplicationContext().getContentResolver(),query,request.remaining(android.os.SystemClock.elapsedRealtime()),
          (found,error)->{
            if(request.remaining(android.os.SystemClock.elapsedRealtime())>0)phoneReply(id,found,error);
            else phoneReply(id,null,PhoneRequest.EXPIRED);
          });
      return;
    }
    else if("call".equals(action)){String number=a.getString(0);if(!number.matches("\\+?[0-9][0-9 ()-]{2,30}"))throw new Exception("Неверный номер");startActivity(new Intent(Intent.ACTION_CALL,Uri.parse("tel:"+Uri.encode(number))));result="Запрос на звонок передан Android.";}
    else if("vibrate".equals(action)){long duration=a.getLong(0);if(duration<1||duration>2000)throw new Exception("Длительность вибрации должна быть от 1 до 2000 мс");android.os.Vibrator vibrator=(android.os.Vibrator)getSystemService(VIBRATOR_SERVICE);if(vibrator==null||!vibrator.hasVibrator())throw new Exception("Вибрация недоступна");vibrator.vibrate(duration);result="Команда вибрации передана Android.";}
    else if("torch".equals(action)){String state=a.getString(0);if(!state.equals("on")&&!state.equals("off"))throw new Exception("Укажите on или off");android.hardware.camera2.CameraManager mgr=(android.hardware.camera2.CameraManager)getSystemService(CAMERA_SERVICE);String found=null;for(String camera:mgr.getCameraIdList()){android.hardware.camera2.CameraCharacteristics chars=mgr.getCameraCharacteristics(camera);Boolean flash=chars.get(android.hardware.camera2.CameraCharacteristics.FLASH_INFO_AVAILABLE);Integer facing=chars.get(android.hardware.camera2.CameraCharacteristics.LENS_FACING);if(Boolean.TRUE.equals(flash)&&facing!=null&&facing==android.hardware.camera2.CameraCharacteristics.LENS_FACING_BACK){found=camera;break;}}if(found==null)throw new Exception("Фонарик не найден");mgr.setTorchMode(found,state.equals("on"));result="Команда фонарику передана Android.";}
    else if("volume".equals(action)){android.media.AudioManager mgr=(android.media.AudioManager)getSystemService(AUDIO_SERVICE);String[] names={"alarm","music","notification","ring","system","call"};int[] streams={android.media.AudioManager.STREAM_ALARM,android.media.AudioManager.STREAM_MUSIC,android.media.AudioManager.STREAM_NOTIFICATION,android.media.AudioManager.STREAM_RING,android.media.AudioManager.STREAM_SYSTEM,android.media.AudioManager.STREAM_VOICE_CALL};if(a.length()==0){JSONObject volumes=new JSONObject();for(int i=0;i<names.length;i++){JSONObject v=new JSONObject();v.put("volume",mgr.getStreamVolume(streams[i]));v.put("max_volume",mgr.getStreamMaxVolume(streams[i]));volumes.put(names[i],v);}result=volumes;}else{if(a.length()!=2)throw new Exception("Укажите канал и уровень");String name=a.getString(0);int stream=-1;for(int i=0;i<names.length;i++)if(names[i].equals(name))stream=streams[i];int level=Integer.parseInt(a.getString(1));if(stream<0||level<0||level>mgr.getStreamMaxVolume(stream))throw new Exception("Неверный канал или уровень");mgr.setStreamVolume(stream,level,0);result="Громкость изменена.";}}
    else throw new Exception("Действие не поддерживается");phoneReply(id,result,null);
  }catch(Exception e){phoneReply(id,null,e.getMessage()==null?"Ошибка Android":e.getMessage());}}
  private static ChatWindowPolicy.Route linkRoute(int localPort,Uri target,boolean mainFrame){
    return ChatWindowPolicy.link(target.getScheme(),target.getHost(),target.getPort(),
        localPort,target.getUserInfo()!=null,mainFrame);
  }

  private static boolean sameLocalOrigin(String base,String target){
    return target!=null&&linkRoute(Uri.parse(base).getPort(),Uri.parse(target),false)==ChatWindowPolicy.Route.CHAT;
  }

  private boolean routeChatLink(String base,Uri target,boolean mainFrame){
    ChatWindowPolicy.Route route=linkRoute(Uri.parse(base).getPort(),target,mainFrame);
    if(route==ChatWindowPolicy.Route.CHAT){
      if(!mainFrame||ChatWindowPolicy.document(route,"GET",target.getEncodedPath()))return false;
      Toast.makeText(this,"Открой файл через «Материалы»",Toast.LENGTH_SHORT).show();
      return true;
    }
    if(route==ChatWindowPolicy.Route.BROWSER){
      try{startActivity(new Intent(Intent.ACTION_VIEW,target.normalizeScheme()).addCategory(Intent.CATEGORY_BROWSABLE));}
      catch(android.content.ActivityNotFoundException|SecurityException unavailable){
        Toast.makeText(this,"Не удалось открыть ссылку в браузере",Toast.LENGTH_SHORT).show();
      }
    }
    return true;
  }
  private void installPetUi(){
    if(petUi==null)try(InputStream input=getAssets().open("eva-pet/ui.js")){
      ByteArrayOutputStream output=new ByteArrayOutputStream();
      byte[] buffer=new byte[4096];
      for(int count;(count=input.read(buffer))!=-1;)output.write(buffer,0,count);
      petUi=output.toString("UTF-8");
    }catch(java.io.IOException error){
      android.util.Log.w("EvaPet","Could not load chat controls",error);
      return;
    }
    web.evaluateJavascript(petUi,null);
  }
  private void updateDefaultHomeButton(){
    if(defaultHomeButton==null)return;
    defaultHomeButton.setEnabled(Home.enabled(this));
    defaultHomeButton.setText(Home.isDefaultHome(this)
        ?"Главный экран Android: Дом Евы":"Назначить Дом Евы главным экраном");
  }
  private void showPetSettings(){
    PetSettingsView options=new PetSettingsView(this);
    CheckBox desktop=options.desktop,pet=options.pet;
    desktop.setChecked(Home.enabled(this));
    pet.setChecked(PetOverlay.enabled(this)&&Settings.canDrawOverlays(this));
    petFeature=pet;
    Button defaultHome=options.defaultHome;defaultHomeButton=defaultHome;
    updateDefaultHomeButton();
    defaultHome.setAlpha(defaultHome.isEnabled()?1f:.5f);
    defaultHome.setOnClickListener(v->Home.chooseDefaultHome(this));
    desktop.setOnClickListener(v->{
      boolean enabled=desktop.isChecked();Home.setEnabled(this,enabled);updateDefaultHomeButton();
      defaultHome.setAlpha(defaultHome.isEnabled()?1f:.5f);
      if(web!=null)web.evaluateJavascript("document.getElementById('home-open').hidden="+!enabled,null);
    });
    pet.setOnClickListener(v->{
      if(!pet.isChecked()||Settings.canDrawOverlays(this)){
        PetOverlay.setEnabled(this,pet.isChecked());syncPet();return;
      }
      pet.setChecked(false);pendingPetPermission=true;
      pendingPetPermission=SystemSettings.overlay(this);
    });
    options.compact.setChecked(PetOverlay.compact(this));
    options.compact.setOnClickListener(v->{PetOverlay.setCompact(this,options.compact.isChecked());syncPet();});
    options.motion.setChecked(PetOverlay.animations(this));
    options.motion.setOnClickListener(v->{PetOverlay.setAnimations(this,options.motion.isChecked());syncPet();});
    options.screen.setChecked(PetScreenTask.enabled(this));
    options.screen.setOnClickListener(v->PetScreenTask.setEnabled(this,options.screen.isChecked()));
    options.anchors.setOnClickListener(v->showPetAnchors());
    options.profiles.setOnClickListener(v->showAppProfiles());
    options.resetDock.setVisibility(PetOverlay.hasDock(this)?android.view.View.VISIBLE:android.view.View.GONE);
    options.resetDock.setOnClickListener(v->{PetOverlay.resetDock(this);v.setVisibility(android.view.View.GONE);syncPet();});
    android.app.AlertDialog dialog=new android.app.AlertDialog.Builder(this,android.R.style.Theme_Material_Dialog_Alert)
        .setTitle("Рабочий стол и питомец").setView(options).setPositiveButton("Готово",null).create();
    dialog.setOnDismissListener(d->{petFeature=null;defaultHomeButton=null;});
    options.show(dialog);
  }
  private void showPetAnchors(){
    boolean enabled=PetOverlay.anchorsEnabled(this);
    new android.app.AlertDialog.Builder(this).setTitle("Опоры для аватара")
      .setMessage("Ева видит границы значков и виджетов, если выбранный рабочий стол передаёт их Android. На Android 14 и новее сверяет их со снимком лаунчера в памяти и сохраняет карту прямоугольников. В приложениях опорой могут служить верх клавиатуры, край диалога и выдвижная нижняя панель. Ева получает их координаты, пока они видны.")
      .setNegativeButton("Закрыть",null)
      .setNeutralButton("В приложениях",(dialog,which)->showAppProfiles())
      .setPositiveButton(enabled&&EvaAccessibility.enabled()?"Выключить опоры":"Включить опоры",(dialog,which)->{
        if(enabled&&EvaAccessibility.enabled()){PetOverlay.setAnchorsEnabled(this,false);return;}
        PetOverlay.setAnchorsEnabled(this,true);
        if(!EvaAccessibility.enabled())SystemSettings.accessibility(this);
      }).show();
  }
  private void showAppProfiles(){
    java.util.List<String> apps=new java.util.ArrayList<>(PetAppProfiles.apps(this));
    if(apps.isEmpty()){
      new android.app.AlertDialog.Builder(this).setTitle("Ева в приложениях")
        .setMessage("Включи опоры и открой нужное приложение. Коснись Евы и выбери шестерёнку в мини-чате.")
        .setPositiveButton("Опоры",(d,w)->showPetAnchors()).setNegativeButton("Закрыть",null).show();
      return;
    }
    if(apps.size()==1||petChat&&!PetAppProfiles.recent().isEmpty()){
      chooseAppProfile(apps.get(0));return;
    }
    String[] labels=new String[apps.size()];
    for(int i=0;i<labels.length;i++)labels[i]=PetAppProfiles.label(this,apps.get(i));
    new android.app.AlertDialog.Builder(this).setTitle("Ева в приложениях")
      .setItems(labels,(d,i)->chooseAppProfile(apps.get(i))).setNegativeButton("Закрыть",null).show();
  }
  private void chooseAppProfile(String app){
    new android.app.AlertDialog.Builder(this).setTitle(PetAppProfiles.label(this,app))
      .setSingleChoiceItems(PetAppProfiles.LABELS,PetAppProfiles.get(this,app),(d,i)->{
        PetAppProfiles.set(this,app,i);d.dismiss();
        if(petChat)closePetChat();
      }).setNegativeButton("Отмена",null).show();
  }

  private void closePetChat(){
    if(!petChat&&!assistantVoice)return;
    discussion.cancel();
    if(recognizer!=null||nativeStartPending){
      nativeStartPending=false;
      releaseRecognizer();
      sendRecognitionFinish("aborted");
    }
    if(nativeTts!=null)nativeTts.stop();
    if(web!=null)web.evaluateJavascript("if(typeof stopVoice==='function')stopVoice();if(typeof conversation==='boolean'&&conversation)document.getElementById('conversation')?.click()",null);
    finish();
  }
  private class ChatBridge {
    private final WebView owner=web;
    final boolean current(){return owner==web;}
    final void inPage(Runnable action){
      runOnUiThread(()->{
        if(current()&&!isDestroyed()&&!isFinishing())action.run();
      });
    }
  }
  public final class EvaBridge extends ChatBridge {
    @JavascriptInterface public boolean screenTaskEnabled(){return PetScreenTask.enabled(MainActivity.this);}
    @JavascriptInterface public void enableScreenTask(boolean enabled){
      if(current())PetScreenTask.setEnabled(MainActivity.this,enabled);
    }
    @JavascriptInterface public String screenTaskMaterial(){
      if(!current()||!PetScreenTask.enabled(MainActivity.this))return "{\"error\":\"Снимок экрана отключён\"}";
      PetScreenTask task=PetScreenTask.find(screenTaskId);
      return resumed&&petComposer()&&task!=null?task.material():"{\"error\":\"Открой Еву поверх приложения ещё раз\"}";
    }
    @JavascriptInterface public void insertTaskReply(String reply){inPage(()->{
      PetScreenTask task=PetScreenTask.find(screenTaskId);
      if(!resumed||!petComposer()||task==null||task.app.isEmpty()||reply==null||reply.isEmpty()||reply.length()>30000){
        Toast.makeText(MainActivity.this,"Поле исходного приложения недоступно",Toast.LENGTH_SHORT).show();return;
      }
      Context app=getApplicationContext();String owner=task.app;
      closePetChat();
      new Handler(android.os.Looper.getMainLooper()).postDelayed(()->{
        String result=EvaAccessibility.insertReply(app,owner,reply);
        Toast.makeText(app,result,Toast.LENGTH_LONG).show();
      },400);
    });}
    @JavascriptInterface public void captureForDiscussion(){inPage(()->{
      if(resumed&&petComposer()&&!isFinishing())discussion.start(web,getWindow());
    });}
    @JavascriptInterface public void previewVersions(String source){inPage(()->{
      if(!resumed||prototypeOwner!=null||source==null||source.length()>180000)return;
      try{
        org.json.JSONArray items=new org.json.JSONArray(source);
        ArrayList<String> versions=new ArrayList<>();
        for(int i=0;i<Math.min(2,items.length());i++)versions.add(items.getString(i));
        if(!versions.isEmpty()){
          Intent preview=new Intent(MainActivity.this,PrototypeActivity.class).putStringArrayListExtra("versions",versions);
          startActivityForResult(preview,PROTOTYPE);
          prototypeOwner=web;
        }
      }catch(org.json.JSONException|android.content.ActivityNotFoundException|SecurityException e){Toast.makeText(MainActivity.this,"Не удалось открыть прототип",Toast.LENGTH_SHORT).show();}
    });}
    @JavascriptInterface public void rememberChatLabel(String label){
      if(label!=null&&label.length()<=100)getSharedPreferences("eva-resume",0).edit().putString("label",label).apply();
    }
    @JavascriptInterface public String incomingMaterials(){return ReceiveMaterial.pending(MainActivity.this);}
    @JavascriptInterface public void dismissMaterial(String id){ReceiveMaterial.remove(MainActivity.this,id);}
    @JavascriptInterface public void shareMaterial(String path){inPage(()->{
      if(!resumed)return;
      try{PetResultFile.share(MainActivity.this,path);}catch(Exception e){Toast.makeText(MainActivity.this,"Не удалось передать файл",Toast.LENGTH_SHORT).show();}
    });}
    @JavascriptInterface public void shareAnswer(String text){inPage(()->{
      if(!resumed||text==null||text.isEmpty()||text.length()>100000)return;
      try{
        Intent share=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text);
        startActivity(Intent.createChooser(share,"Поделиться ответом"));
      }catch(android.content.ActivityNotFoundException|SecurityException unavailable){
        Toast.makeText(MainActivity.this,"Не удалось передать ответ",Toast.LENGTH_SHORT).show();
      }
    });}
    @JavascriptInterface public void openMaterial(String path){inPage(()->{
      if(!resumed)return;
      try{PetResultFile.view(MainActivity.this,path);}catch(Exception e){Toast.makeText(MainActivity.this,"Не удалось открыть файл",Toast.LENGTH_SHORT).show();}
    });}
    @JavascriptInterface public String presenceProfile(){return EvaPresence.webProfile(MainActivity.this);}
    @JavascriptInterface public void requestEvaSurface(String key){
      if(!"widget".equals(key)&&!"tile".equals(key))return;
      inPage(()->{
        if(resumed&&!petChat&&!assistantVoice&&pageReady)EvaDestinations.requestSurface(MainActivity.this,key);
      });
    }
    @JavascriptInterface public void openHome(){
      inPage(()->{if(Home.enabled(MainActivity.this))Home.openWorkspace(MainActivity.this);});
    }
    @JavascriptInterface public boolean homeEnabled(){return Home.enabled(MainActivity.this);}
    @JavascriptInterface public void openPetResult(String path){inPage(()->{
      if(!resumed||!petChat)return;
      try{PetResultFile.view(MainActivity.this,path);}
      catch(Exception e){Toast.makeText(MainActivity.this,"Не удалось открыть файл результата",Toast.LENGTH_SHORT).show();}
    });}
    @JavascriptInterface public void petAppProfile(){inPage(()->{if(resumed)showAppProfiles();});}
    @JavascriptInterface public void petMap(){inPage(()->{
      if(!petChat||!resumed||service==null)return;
      service.openPetMap();
      closePetChat();
    });}
    @JavascriptInterface public void petSettings(){inPage(()->{if(resumed&&!petChat)showPetSettings();});}
    @JavascriptInterface public void minimizeChat(){inPage(()->{
      if(resumed&&!petChat&&!assistantVoice)minimizeFullChat();
    });}
    @JavascriptInterface public void closePetChat(){inPage(MainActivity.this::closePetChat);}
    @JavascriptInterface public void petComposerDetails(){inPage(()->{
      if(!usesSmallComposer()||!resumed||petComposerDetails)return;
      petComposerDetails=true;enableFullscreen();startAssistantIfReady();
    });}
    @JavascriptInterface public void expandPetChat(){inPage(()->{
      if(!petChat&&!assistantVoice)return;
      if(assistantVoice){
        if(web!=null)web.evaluateJavascript("window.evaStopAssistant?.()",null);
        EvaVoiceService.setChatActive(false);
      }
      setIntent(new Intent(MainActivity.this,MainActivity.class));
      updateLaunchMode(getIntent());
      enableFullscreen();
      syncPet();
      startAssistantIfReady();
    });}

    @JavascriptInterface public void voiceSettings(){inPage(()->{
      returningFromVoiceSettings=SystemSettings.open(MainActivity.this,new Intent("com.android.settings.TTS_SETTINGS"),
          new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS),new Intent(Settings.ACTION_SETTINGS));
      if(returningFromVoiceSettings)voicesUpdatedAt=-1;
    });}
    @JavascriptInterface public void filePermission(){inPage(()->{
      if(!resumed||askingFiles||hasFilePermission())return;
      if(askingMic||phoneAccess!=null){
        Toast.makeText(MainActivity.this,"Сначала ответь на запрос разрешения Android",Toast.LENGTH_SHORT).show();
        return;
      }
      askingFiles=true;
      try{
        requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE,Manifest.permission.WRITE_EXTERNAL_STORAGE},FILES);
      }catch(RuntimeException unavailable){
        askingFiles=false;
        Toast.makeText(MainActivity.this,"Не удалось запросить доступ к файлам",Toast.LENGTH_SHORT).show();
      }
    });}
    @JavascriptInterface public boolean hasFilePermission(){return checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)==PackageManager.PERMISSION_GRANTED;}
  }
  public final class NativeVoiceBridge extends ChatBridge {
    @JavascriptInterface public void setEditing(boolean editing){inPage(()->{
      if(editorActive==editing)return;
      editorActive=editing;
      if(petComposer())return;
      if(assistantVoice){enableFullscreen();return;}
      if(petChat)enableFullscreen();
      if(editing){
        getWindow().getDecorView().setSystemUiVisibility(android.view.View.SYSTEM_UI_FLAG_VISIBLE);
        getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
      }else enableFullscreen();
    });}
    @JavascriptInterface public void setVoiceChatActive(boolean active){EvaVoiceService.setChatActive(active);}
    @JavascriptInterface public boolean wakeEnabled(){return EvaVoiceService.enabled(MainActivity.this);}
    @JavascriptInterface public String wakeStatus(){return getSharedPreferences("eva_wake",0).getString("status","Выключено");}
    @JavascriptInterface public void setWakeEnabled(boolean enabled){inPage(()->{
      wakeStartPending=enabled&&checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED;
      if(wakeStartPending)askForMicrophone();
      else EvaVoiceService.setEnabled(MainActivity.this,enabled);
    });}
    @JavascriptInterface public void startRecognition(String lang){inPage(()->{
      recognitionLanguage="ru-RU";
      nativeStartPending=checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED;
      if(nativeStartPending)askForMicrophone();
      else startNativeRecognition();
    });}
    @JavascriptInterface public String voices(){return nativeVoices.json();}
    @JavascriptInterface public void speak(String text,float pitch,float rate,String id){speakVoice(text,pitch,rate,id,"");}
    @JavascriptInterface public void speakVoice(String text,float pitch,float rate,String id,String selected){inPage(()->{
      String error="synthesis-unavailable";
      try{
        if(nativeTtsReady&&nativeTts!=null&&nativeVoices.apply(nativeTts,selected)){
          nativeTts.setPitch(Math.max(.5f,Math.min(2f,pitch)));
          nativeTts.setSpeechRate(Math.max(.5f,Math.min(2f,rate)));
          if(nativeTts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id)!=TextToSpeech.ERROR)return;
          error="synthesis-failed";
        }
      }catch(RuntimeException unavailable){
        android.util.Log.w("EvaVoice","Android speech engine stopped responding");
      }
      runJs("window.__nativeSpeechFinish?.("+JSONObject.quote(id)+","+JSONObject.quote(error)+")");
    });}
    @JavascriptInterface public void stopSpeech(){inPage(()->{if(nativeTts!=null)nativeTts.stop();});}
    @JavascriptInterface public void stopRecognition(){inPage(()->{
      if(nativeStartPending){nativeStartPending=false;sendRecognitionFinish("aborted");}
      else if(recognizer!=null)recognizer.stopListening();
    });}
  }
  @Override protected void onStart(){
    super.onStart();
    visibleChats.show(this,petComposer());
    CodexService.refreshPet();
  }
  @Override protected void onResume(){
    super.onResume();
    resumeVoices();
    // Android pauses before onNewIntent. Retain the previous visibility until onStop.
    chatVisible=true;resumed=true;
    if(web==null&&service!=null&&!service.url.isEmpty())changed();
    if(pendingPetPermission){
      pendingPetPermission=false;
      if(Settings.canDrawOverlays(this))PetOverlay.setEnabled(this,true);
    }
    if(petFeature!=null)petFeature.setChecked(PetOverlay.enabled(this)&&Settings.canDrawOverlays(this));
    updateDefaultHomeButton();
    syncPet();
    if(isAssist(getIntent()))EvaVoiceService.setChatActive(true);
  }
  @Override protected void onPause(){
    resumed=false;
    discussion.cancel();
    super.onPause();
  }
  @Override protected void onStop(){
    chatVisible=false;
    visibleChats.hide(this);
    CodexService.refreshPet();
    super.onStop();
  }
  @Override protected void onDestroy(){
    if(!isChangingConfigurations())PetScreenTask.release(screenTaskId);
    if(assistantVoice||petChat)EvaVoiceService.setChatActive(false);
    if(service!=null)service.detach(this);
    if(bound)unbindService(connection);
    if(nativeTts!=null){nativeTts.shutdown();nativeTts=null;}
    releaseRecognizer();
    discardChatView();
    super.onDestroy();
  }
  @Override public void onBackPressed(){
    if(pageReady&&web!=null){
      WebView current=web;
      boolean compact=petChat||assistantVoice;
      current.evaluateJavascript("window.evaDismissQuickActions?.() === true || "+
          "(window.evaChatBack?.() ?? window.evaPetGameBack?.()) === true",handled->{
        if(current!=web||compact!=(petChat||assistantVoice)||"true".equals(handled)||!resumed)return;
        continueBack();
      });
    }else continueBack();
  }
  private void continueBack(){
    if(petChat||assistantVoice)closePetChat();
    else minimizeFullChat();
  }
  private void minimizeFullChat(){
    if(!moveTaskToBack(true))super.onBackPressed();
  }
}

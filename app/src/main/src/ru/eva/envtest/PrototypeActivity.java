package ru.eva.envtest;

import android.app.Activity;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.*;
import android.widget.*;
import java.util.ArrayList;

/** Offline, bridge-free preview for self-contained HTML variants. */
public final class PrototypeActivity extends Activity {
    private static final String INDEX="index";
    private ArrayList<String> variants;
    private FrameLayout content;
    private Button discuss;
    private WebView preview;
    private int selected;

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        variants=getIntent().getStringArrayListExtra("versions");
        if(variants==null||variants.isEmpty()||variants.size()>2||variants.contains(null)){finish();return;}
        selected=variants.size()-1;
        if(state!=null)selected=Math.max(0,Math.min(selected,state.getInt(INDEX,selected)));
        LinearLayout layout=new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setBackgroundColor(ShellStatus.BACKGROUND);
        getWindow().setStatusBarColor(ShellStatus.BACKGROUND);
        getWindow().setNavigationBarColor(ShellStatus.BACKGROUND);
        LinearLayout bar=new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        int gap=ShellStatus.dp(this,6);
        bar.setPadding(gap,gap,gap,gap);
        layout.addView(bar,new LinearLayout.LayoutParams(-1,-2));
        Button close=ShellStatus.button(this,"В чат",v->finish());
        bar.addView(close,new LinearLayout.LayoutParams(0,-2,1));
        Configuration config=getResources().getConfiguration();
        boolean narrow=config.screenWidthDp<360f*Math.max(1f,config.fontScale);
        if(variants.size()>1){
            RadioGroup choices=selector(narrow);
            if(narrow)layout.addView(choices,new LinearLayout.LayoutParams(-1,-2));
            else bar.addView(choices);
        }
        discuss=ShellStatus.button(this,"Обсудить",v->{
            if(preview==null)return;
            setResult(RESULT_OK,new Intent().putExtra(INDEX,selected));
            finish();
        });
        LinearLayout.LayoutParams action=new LinearLayout.LayoutParams(0,-2,1.35f);
        action.leftMargin=gap;
        bar.addView(discuss,action);
        content=new FrameLayout(this);
        layout.addView(content,new LinearLayout.LayoutParams(-1,0,1));
        setContentView(layout);
        openPreview();
    }

    private RadioGroup selector(boolean narrow){
        RadioGroup group=new RadioGroup(this);
        group.setOrientation(RadioGroup.HORIZONTAL);
        group.setGravity(Gravity.CENTER);
        for(int i=0;i<variants.size();i++){
            String label=i==0?"А":"Б";
            RadioButton option=new RadioButton(this);
            option.setId(View.generateViewId());
            option.setText(narrow?"Вариант "+label:label);
            option.setContentDescription("Вариант "+label);
            option.setTextColor(ShellStatus.TEXT);
            option.setButtonTintList(ColorStateList.valueOf(ShellStatus.ACCENT));
            option.setMinHeight(ShellStatus.dp(this,48));
            option.setMinWidth(ShellStatus.dp(this,52));
            group.addView(option,narrow?new RadioGroup.LayoutParams(0,-2,1):new RadioGroup.LayoutParams(-2,-2));
            if(i==selected)group.check(option.getId());
        }
        group.setOnCheckedChangeListener((g,id)->{
            int index=g.indexOfChild(g.findViewById(id));
            if(index<0||index==selected)return;
            selected=index;
            if(preview==null)openPreview();else show();
        });
        return group;
    }

    private void openPreview(){
        content.removeAllViews();
        try{preview=new WebView(this);}
        catch(RuntimeException unavailable){failed("Системный WebView недоступен. Проверь обновления Android.");return;}
        WebSettings settings=preview.getSettings();
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setBlockNetworkLoads(true);
        settings.setJavaScriptEnabled(true);
        preview.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return true;}
            @Override public boolean shouldOverrideUrlLoading(WebView view,String url){return true;}
            @Override public void onPageFinished(WebView view,String url){
                if(view==preview)discuss.setEnabled(true);
            }
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                if(view==preview)failed("Android остановил предпросмотр. Можно открыть вариант заново.");
                return true;
            }
        });
        content.addView(preview,new FrameLayout.LayoutParams(-1,-1));
        show();
    }

    private void show(){
        discuss.setEnabled(false);
        String policy="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; frame-src 'none'; base-uri 'none'\">";
        preview.loadDataWithBaseURL(null,policy+variants.get(selected),"text/html","utf-8",null);
    }

    private void failed(String reason){
        discard();
        discuss.setEnabled(false);
        ShellStatus error=new ShellStatus(this,"Прототип",reason,false);
        error.action("Повторить",v->openPreview());
        content.addView(error,new FrameLayout.LayoutParams(-1,-1));
    }

    private void discard(){
        if(preview==null)return;
        content.removeView(preview);
        preview.destroy();
        preview=null;
    }

    @Override protected void onSaveInstanceState(Bundle state){
        state.putInt(INDEX,selected);
        super.onSaveInstanceState(state);
    }

    @Override protected void onPause(){if(preview!=null)preview.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();if(preview!=null)preview.onResume();}
    @Override protected void onDestroy(){discard();super.onDestroy();}
}

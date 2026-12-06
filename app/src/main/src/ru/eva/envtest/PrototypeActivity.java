package ru.eva.envtest;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.*;
import android.widget.*;
import java.util.ArrayList;

/** Offline, bridge-free preview for self-contained HTML variants. */
public final class PrototypeActivity extends Activity {
    private WebView preview;
    private int selected;
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        ArrayList<String> variants=getIntent().getStringArrayListExtra("versions");
        if(variants==null||variants.isEmpty()){finish();return;}
        LinearLayout layout=new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar=new LinearLayout(this);
        Button close=new Button(this);close.setText("В чат");close.setOnClickListener(v->finish());bar.addView(close);
        preview=new WebView(this);
        WebSettings settings=preview.getSettings();
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setBlockNetworkLoads(true);
        settings.setJavaScriptEnabled(true);
        preview.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return true;}
            @Override public boolean shouldOverrideUrlLoading(WebView view,String url){return true;}
        });
        for(int i=0;i<variants.size();i++){
            final int index=i;
            final String html=variants.get(i);
            Button button=new Button(this);button.setText(i==0?"A":"Б");
            button.setOnClickListener(v->{selected=index;show(html);});bar.addView(button);
        }
        Button discuss=new Button(this);discuss.setText("Обсудить");
        discuss.setOnClickListener(v->{setResult(RESULT_OK,new android.content.Intent().putExtra("index",selected));finish();});bar.addView(discuss);
        selected=variants.size()-1;
        layout.addView(bar);layout.addView(preview,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);
        show(variants.get(variants.size()-1));
    }
    private void show(String html){
        String policy="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; frame-src 'none'; base-uri 'none'\">";
        preview.loadDataWithBaseURL(null,policy+html,"text/html","utf-8",null);
    }
    @Override protected void onDestroy(){if(preview!=null)preview.destroy();super.onDestroy();}
}

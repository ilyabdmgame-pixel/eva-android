package ru.eva.envtest;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

/** Native fallback for a small window, large type, or a temporarily unavailable WebView. */
final class ShellStatus extends ScrollView {
    static final int BACKGROUND=0xff141124,ACCENT=0xffd0baff,TEXT=0xfff4eeff;
    private final LinearLayout body;
    private final TextView message;

    ShellStatus(Context context,String title,String text,boolean progress){
        super(context);
        setFillViewport(true);
        setBackgroundColor(BACKGROUND);
        body=new LinearLayout(context);
        body.setGravity(Gravity.CENTER);
        body.setOrientation(LinearLayout.VERTICAL);
        int outer=dp(context,20);
        body.setPadding(outer,outer,outer,outer);
        addView(body,new ScrollView.LayoutParams(-1,-2));
        if(title!=null){
            TextView heading=new TextView(context);
            heading.setText(title);heading.setTextColor(ACCENT);
            heading.setTextSize(24);heading.setTypeface(Typeface.DEFAULT_BOLD);
            heading.setGravity(Gravity.CENTER);
            if(Build.VERSION.SDK_INT>=28)heading.setAccessibilityHeading(true);
            body.addView(heading);
        }
        message=new TextView(context);
        message.setTextColor(TEXT);message.setTextSize(16);message.setText(text);
        message.setGravity(Gravity.CENTER);message.setLineSpacing(0,1.08f);
        message.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        int pad=dp(context,14);
        message.setPadding(0,pad,0,pad);
        body.addView(message);
        if(progress){
            ProgressBar indicator=new ProgressBar(context);
            indicator.setIndeterminateTintList(ColorStateList.valueOf(ACCENT));
            indicator.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            int size=dp(context,32);
            body.addView(indicator,new LinearLayout.LayoutParams(size,size));
        }
    }

    void update(String text){message.setText(text);}

    void action(String name,View.OnClickListener click){
        Button button=button(getContext(),name,click);
        LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-2,-2);
        params.topMargin=dp(getContext(),12);
        body.addView(button,params);
    }

    static int dp(Context context,int size){
        return Math.round(context.getResources().getDisplayMetrics().density*size);
    }

    static Button button(Context context,String name,View.OnClickListener click){
        Button button=new Button(context);
        button.setText(name);button.setAllCaps(false);button.setTextSize(15);
        button.setMinWidth(0);button.setMinimumWidth(dp(context,48));button.setMinHeight(dp(context,48));
        button.setTextColor(new ColorStateList(new int[][]{{android.R.attr.state_enabled},{}},new int[]{TEXT,0xffb2a8c6}));
        int pad=dp(context,14);
        button.setPadding(pad,pad/2,pad,pad/2);
        GradientDrawable shape=new GradientDrawable();
        shape.setColor(0xff493d68);shape.setCornerRadius(dp(context,14));
        button.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33ffffff),shape,null));
        button.setOnClickListener(click);
        return button;
    }
}

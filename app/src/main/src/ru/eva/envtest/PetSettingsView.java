package ru.eva.envtest;

import android.app.AlertDialog;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** Scrollable, touch-sized settings, including small landscape windows and large text. */
final class PetSettingsView extends ScrollView {
    final CheckBox desktop,pet,compact,motion,screen;
    final Button defaultHome,anchors,profiles,resetDock;
    private final LinearLayout column;
    private static final int PAPER=0xff201c32,CARD=0xff332c49;
    private static final int TEXT=0xfff7f1ff,HINT=0xffd0c6e1,ACCENT=0xffd4bdff;

    PetSettingsView(Context context){
        super(context);
        setClipToPadding(false);
        setPadding(dp(18),dp(6),dp(18),dp(4));
        column=group();
        addView(column,new ScrollView.LayoutParams(-1,-2));
        LinearLayout home=card("Рабочий стол");
        desktop=toggle(home,"Тема рабочего стола");
        defaultHome=button(home,"Настроить главный экран");
        LinearLayout settings=card("Питомец");
        pet=toggle(settings,"Питомец поверх приложений");
        compact=toggle(settings,"Компактный размер");
        motion=toggle(settings,"Анимации питомца");
        describe(settings,"Если в Android отключены анимации, Ева тоже останется на месте.");
        anchors=button(settings,"Опоры питомца");
        profiles=button(settings,"Поведение в приложениях");
        resetDock=button(settings,"Сбросить позицию у края");
        LinearLayout material=card("Задачи из мини-чата");
        screen=toggle(material,"Добавлять снимок экрана");
        describe(material,"При касании Евы открытое приложение попадает на снимок. При отправке задачи снимок сохранится в Documents/Codex и уйдёт в Codex вместе с текстом. В меню «Действия» можно выбрать «Без экрана».");
        describe(material,Build.VERSION.SDK_INT<30?"Снимки доступны с Android 11.":
            "Для снимков нужна служба специальных возможностей Евы. Включение этого пункта не выдаёт разрешений.");
        if(Build.VERSION.SDK_INT<30)screen.setEnabled(false);
    }

    void show(AlertDialog dialog){
        dialog.show();
        if(dialog.getWindow()!=null)dialog.getWindow().setBackgroundDrawable(panel(PAPER,22));
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setTextColor(ACCENT);
    }

    private int dp(int value){return Math.round(value*getResources().getDisplayMetrics().density);}
    private GradientDrawable panel(int color,int radius){
        GradientDrawable background=new GradientDrawable();
        background.setColor(color);
        background.setCornerRadius(dp(radius));
        return background;
    }

    private LinearLayout group(){
        LinearLayout box=new LinearLayout(getContext());
        box.setOrientation(LinearLayout.VERTICAL);
        return box;
    }

    private static LinearLayout.LayoutParams row(){
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private LinearLayout card(String name){
        LinearLayout box=group();
        box.setPadding(dp(12),dp(10),dp(12),dp(12));
        box.setBackground(panel(CARD,16));
        LinearLayout.LayoutParams params=row();params.topMargin=dp(10);
        column.addView(box,params);
        TextView heading=new TextView(getContext());
        heading.setText(name);heading.setTextColor(ACCENT);heading.setTextSize(15);
        heading.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        if(Build.VERSION.SDK_INT>=28)heading.setAccessibilityHeading(true);
        box.addView(heading,row());
        return box;
    }

    private CheckBox toggle(LinearLayout box,String title){
        CheckBox check=new CheckBox(getContext());
        check.setMinHeight(dp(48));check.setText(title);check.setTextSize(16);check.setTextColor(TEXT);
        check.setButtonTintList(ColorStateList.valueOf(ACCENT));
        box.addView(check,row());
        return check;
    }

    private Button button(LinearLayout box,String title){
        Button action=new Button(getContext());
        action.setText(title);action.setAllCaps(false);action.setTextSize(15);action.setTextColor(TEXT);
        action.setGravity(Gravity.CENTER_VERTICAL|Gravity.START);
        action.setMinHeight(dp(48));
        action.setPadding(dp(12),dp(8),dp(12),dp(8));
        action.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33ffffff),panel(0xff493d68,12),null));
        LinearLayout.LayoutParams params=row();params.topMargin=dp(6);
        box.addView(action,params);
        return action;
    }

    private void describe(LinearLayout box,String text){
        TextView description=new TextView(getContext());
        description.setText(text);description.setTextSize(14);description.setTextColor(HINT);
        description.setPadding(dp(2),dp(2),dp(2),dp(6));description.setLineSpacing(0,1.08f);
        box.addView(description,row());
    }
}

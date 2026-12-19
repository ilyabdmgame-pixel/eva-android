package ru.eva.envtest;

import java.util.IdentityHashMap;
import java.util.Map;

final class PetAppPolicy {
    enum Presentation { OVER_APPS, ANCHORED_COMPOSER, HIDDEN }

    static int normalHeightDp(boolean compact){return compact?96:126;}
    static int normalWidthDp(boolean compact){return compact?72:94;}
    static int bodyHeight(int normal,int width,int height){
        return Math.max(1,Math.min(normal,width>height?height/3:height));
    }

    static final class ChatVisibility {
        private final Map<Object,Boolean> visibleWindows=new IdentityHashMap<>();

        void show(Object window,boolean anchoredComposer){visibleWindows.put(window,anchoredComposer);}
        void changeMode(Object window,boolean anchoredComposer){visibleWindows.replace(window,anchoredComposer);}
        void hide(Object window){visibleWindows.remove(window);}

        Presentation presentation(){
            if(visibleWindows.containsValue(Boolean.FALSE))return Presentation.HIDDEN;
            return visibleWindows.isEmpty()?Presentation.OVER_APPS:Presentation.ANCHORED_COMPOSER;
        }
    }

    static int keyboardChairY(int height,int spriteHeight,int edgeTop){
        int y=edgeTop-Math.round(spriteHeight*PetChair.FLOOR_CONTACT);
        return y>=0&&y+spriteHeight<=height?y:-1;
    }

    static int aboveEditor(int seatY,int spriteHeight,int editorTop){
        int raised=editorTop-spriteHeight;
        return raised>=0?Math.min(seatY,raised):seatY;
    }

    static int keyboardDockY(int preferred,int ceiling,int spriteHeight,int keyboardTop){
        return Math.max(0,Math.min(Math.min(preferred,ceiling),keyboardTop-spriteHeight));
    }

    static boolean keyboardOccluded(int y,int spriteHeight,int keyboardTop){
        return y+Math.round(spriteHeight*PetChair.FLOOR_CONTACT)>keyboardTop;
    }

    static boolean showWorkBadge(boolean automatic,boolean hidden,boolean typing,boolean watching){
        return automatic&&!hidden&&!typing&&!watching;
    }

    static final int NOTICE_MS=6000;
    static float badgeScale(long remaining,boolean animate){
        if(remaining<=0)return 0;
        if(!animate)return 1;
        return PetMotion.ease((NOTICE_MS-remaining)/230f)*PetMotion.ease(remaining/300f);
    }

    static int[] keyboardChairSpan(int width,int spriteWidth,int left,int right){
        int inset=Math.round(spriteWidth*PetChair.FOOT_INSET);
        int first=Math.max(0,left-inset);
        int last=Math.min(width-spriteWidth,right-spriteWidth+inset);
        return first<=last?new int[]{first,last}:null;
    }

    static int cost(int low,int y,int x,int previousX,int height,int buttonCount,
        boolean overlapsEditor,boolean overlapsKeyboard,boolean abovePlayer){
        int score=(low-y)*2+Math.abs(x-previousX)/9+buttonCount*height*3;
        if(overlapsEditor)score+=height*8;
        if(overlapsKeyboard)score+=height*10;
        if(abovePlayer)score+=height;
        return score;
    }

    static boolean watching(boolean player,boolean pauseControl,boolean audible,boolean largeGenericSurface,
        boolean videoApp){
        return player&&(pauseControl||audible&&(!largeGenericSurface||videoApp));
    }
}

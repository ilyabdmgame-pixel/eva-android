package ru.eva.envtest;

import java.util.Arrays;

final class PetAppPolicyTest {
    public static void main(String[] args){
        chatVisibility();
        if(!PetAppPolicy.showWorkBadge(true,false,false,false)||
            PetAppPolicy.showWorkBadge(false,false,false,false)||
            PetAppPolicy.showWorkBadge(true,true,false,false)||
            PetAppPolicy.showWorkBadge(true,false,true,false)||
            PetAppPolicy.showWorkBadge(true,false,false,true))
            throw new AssertionError("Work feedback must respect private, quiet, video and typing states");
        if(PetAppPolicy.badgeScale(6000,true)!=0||PetAppPolicy.badgeScale(5000,true)!=1||
            PetAppPolicy.badgeScale(150,true)!=.5f||PetAppPolicy.badgeScale(150,false)!=1||
            PetAppPolicy.badgeScale(0,false)!=0)
            throw new AssertionError("Work feedback animation and reduced-motion expiry");
        if(PetAppPolicy.normalHeightDp(false)!=126||PetAppPolicy.normalWidthDp(false)!=94||
            PetAppPolicy.normalHeightDp(true)!=96||PetAppPolicy.normalWidthDp(true)!=72)
            throw new AssertionError("Default geometry and compact touch size");
        if(PetAppPolicy.bodyHeight(410,1200,2445)!=410||PetAppPolicy.bodyHeight(410,2445,960)!=320||
            PetAppPolicy.bodyHeight(312,2445,960)!=312||PetAppPolicy.bodyHeight(410,300,360)!=360)
            throw new AssertionError("Body scale must fit landscape and compact displays");
        int floor=Math.round(410*PetChair.FLOOR_CONTACT);
        if(PetAppPolicy.keyboardOccluded(1441-floor,410,1441)||
           !PetAppPolicy.keyboardOccluded(0,410,180)||
           PetAppPolicy.keyboardDockY(1040,218,410,572)!=162||
           PetAppPolicy.keyboardDockY(1040,218,410,200)!=0||
           PetAppPolicy.aboveEditor(1040,410,1330)!=920||
           PetAppPolicy.aboveEditor(1040,410,150)!=1040)
            throw new AssertionError("A dock must clear the keyboard, avoid the editor and never park off screen");
        if(PetAppPolicy.keyboardChairY(2445,410,1441)+floor!=1441||
            PetAppPolicy.keyboardChairY(2445,410,1450)+floor!=1450||
            PetAppPolicy.keyboardChairY(420,360,180)!=-1)
            throw new AssertionError("Chair feet must meet the keyboard edge as it moves");
        if(!Arrays.equals(PetAppPolicy.keyboardChairSpan(1200,306,0,1200),new int[]{0,894})||
            !Arrays.equals(PetAppPolicy.keyboardChairSpan(1200,306,650,970),new int[]{570,744})||
            PetAppPolicy.keyboardChairSpan(1200,306,655,790)!=null)
            throw new AssertionError("Fit both chair feet on full-width or floating keyboard edges");
        int safe=PetAppPolicy.cost(900,900,700,0,1200,0,false,false,false);
        int overButton=PetAppPolicy.cost(900,900,0,0,1200,1,false,false,false);
        int overInput=PetAppPolicy.cost(900,900,0,0,1200,0,true,true,false);
        int high=PetAppPolicy.cost(900,650,0,0,1200,0,false,false,false);
        if(safe>=high||high>=overButton||overButton>=overInput)
            throw new AssertionError("Prefer clear bottom corner to hovering over controls");
        if(PetAppPolicy.watching(true,false,true,true,false)||
            PetAppPolicy.watching(false,false,true,false,true)||
            !PetAppPolicy.watching(true,true,false,false,false)||
            !PetAppPolicy.watching(true,false,true,false,false))
            throw new AssertionError("A video needs visible player and playback evidence");
        System.out.println("App policy: chat visibility, corner placement, control avoidance, video playback signals");
    }

    private static void chatVisibility(){
        PetAppPolicy.ChatVisibility visibility=new PetAppPolicy.ChatVisibility();
        Object firstChat=new Object();
        Object secondChat=new Object();
        visibility.changeMode(firstChat,false);
        expect(visibility,PetAppPolicy.Presentation.OVER_APPS);
        visibility.show(firstChat,false);
        visibility.show(secondChat,false);
        visibility.hide(firstChat);
        expect(visibility,PetAppPolicy.Presentation.HIDDEN);

        visibility.changeMode(secondChat,true);
        expect(visibility,PetAppPolicy.Presentation.ANCHORED_COMPOSER);
        visibility.show(firstChat,false);
        expect(visibility,PetAppPolicy.Presentation.HIDDEN);
        visibility.hide(firstChat);
        expect(visibility,PetAppPolicy.Presentation.ANCHORED_COMPOSER);
        visibility.changeMode(secondChat,false);
        expect(visibility,PetAppPolicy.Presentation.HIDDEN);
        visibility.hide(secondChat);
        expect(visibility,PetAppPolicy.Presentation.OVER_APPS);
    }

    private static void expect(PetAppPolicy.ChatVisibility visibility,PetAppPolicy.Presentation expected){
        if(visibility.presentation()!=expected)
            throw new AssertionError("Expected "+expected+", got "+visibility.presentation());
    }
}

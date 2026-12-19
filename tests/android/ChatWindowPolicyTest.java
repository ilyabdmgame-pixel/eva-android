package ru.eva.envtest;

import static ru.eva.envtest.ChatWindowPolicy.Route.*;

public final class ChatWindowPolicyTest {
    private static void check(boolean value,String what){
        if(!value)throw new AssertionError(what);
    }

    public static void main(String[] args){
        for(boolean main:new boolean[]{true,false}){
            check(ChatWindowPolicy.link("http","127.0.0.1",15432,15432,false,main)==CHAT,"Local WebView route");
            check(ChatWindowPolicy.link("https","example.org",-1,15432,false,main)==(main?BROWSER:BLOCK),
                "External browsers are only for the main frame");
            check(ChatWindowPolicy.link("https","127.0.0.1",15432,15432,false,main)==BLOCK,"Unexpected local scheme");
            check(ChatWindowPolicy.link("http","127.0.0.1",15432,15432,true,main)==BLOCK,"User-info URI");
            check(ChatWindowPolicy.link("http",null,-1,15432,false,main)==BLOCK,"Missing host");
            check(ChatWindowPolicy.link("content","example.org",-1,15432,false,main)==BLOCK,"Content link");
        }
        check(ChatWindowPolicy.document(CHAT,"GET","/"),"The injected UI did not load");
        check(!ChatWindowPolicy.document(CHAT,"POST","/"),"POST replaced the native document");
        check(!ChatWindowPolicy.document(CHAT,"GET","/chat-image"),"Media replaced the chat document");
        check(!ChatWindowPolicy.document(BROWSER,"GET","/"),"External document in chat WebView");
        check(!ChatWindowPolicy.document(BLOCK,"GET","/"),"Untrusted document in chat WebView");
        ChatWindowPolicy.Picker<String> picker=new ChatWindowPolicy.Picker<>();
        int abandoned=picker.begin("old",true);
        check(picker.busy()&&picker.multiple()&&"old".equals(picker.cancel()),"Old callback must be returned once");
        int active=picker.begin("current",false);
        check(!picker.multiple()&&active!=abandoned,"Each picker owns its mode and result");
        check(picker.take(abandoned)==null&&picker.busy(),"Stale file was delivered into another chat");
        check("current".equals(picker.take(active))&&picker.take(active)==null,"Double completion");
        for(int i=0;i<65536;i++){
            int request=picker.begin("x",true);
            check(request>=4096&&request<65535&&"x".equals(picker.take(request)),"Reserved activity request code");
        }
        for(float density:new float[]{1,2.4f,3.25f,4}){
            for(int width:new int[]{320,960,1200,2496}){
                for(int height:new int[]{460,960,1920,2640}){
                    for(int ime=0;ime<height-110;ime+=39){
                        ChatWindowPolicy.Panel p=ChatWindowPolicy.panel(width,height,22,44,13,48,ime,density);
                        check(p.width>0&&p.width<=width-35&&p.height>0,"Invalid split-screen bounds");
                        check(p.y>=44&&p.y+p.height<=height-Math.max(48,ime),"Keyboard or system-bar overlap");
                    }
                }
            }
        }
        ChatWindowPolicy.Panel normal=ChatWindowPolicy.panel(1080,2240,0,50,0,58,810,3);
        ChatWindowPolicy.Panel edge=ChatWindowPolicy.panel(1080,2240,0,50,0,0,810,3);
        check(normal.y==edge.y&&normal.height==edge.height,"Navigation padding deducted twice from IME");
        System.out.println("Chat shell: panel bounds, navigation routes and unique file results passed.");
    }
}

package ru.eva.envtest;

/** Navigation and window geometry shared by the Android host and its JVM tests. */
final class ChatWindowPolicy {
    private ChatWindowPolicy(){}

    enum Route { CHAT, BROWSER, BLOCK }

    static Route link(String scheme,String host,int port,int localPort,boolean credentials,boolean mainFrame){
        boolean http="http".equalsIgnoreCase(scheme);
        if(credentials||host==null||host.isEmpty()||(!http&&!"https".equalsIgnoreCase(scheme)))
            return Route.BLOCK;
        if("127.0.0.1".equals(host)&&port==localPort)
            return http&&localPort>0?Route.CHAT:Route.BLOCK;
        return mainFrame?Route.BROWSER:Route.BLOCK;
    }

    // The local HTTP service has one WebView document. Other endpoints serve media and API data.
    static boolean document(Route route,String method,String path){
        return route==Route.CHAT&&"GET".equalsIgnoreCase(method)&&("/".equals(path)||"".equals(path));
    }

    static final class Panel {
        final int width,height,y;
        Panel(int width,int height,int y){this.width=width;this.height=height;this.y=y;}
    }

    static Panel panel(int width,int height,int left,int top,int right,int bottom,int ime,float density){
        int gap=Math.round(8*density);
        int usableWidth=Math.max(1,width-left-right);
        // The navigation bar and keyboard both count from the same lower edge.
        int usableHeight=Math.max(1,height-top-Math.max(bottom,ime));
        int available=Math.max(1,usableHeight-2*gap);
        float fraction=ime>0||usableWidth>usableHeight?.94f:.72f;
        int h=Math.min(available,Math.max(Math.round(280*density),Math.round(available*fraction)));
        int w=Math.max(1,Math.min(usableWidth-2*gap,Math.round(600*density)));
        return new Panel(w,h,top+Math.max(0,usableHeight-gap-h));
    }

    // When the WebView changes, the system picker may still have an old result
    // to deliver. Each launch owns one callback until consumed or cancelled.
    static final class Picker<T> {
        private int request=4095;
        private T callback;
        private boolean multiple;
        boolean busy(){return callback!=null;}
        int begin(T callback,boolean multiple){
            if(busy()||callback==null)throw new IllegalStateException("File picker already in use");
            this.callback=callback;this.multiple=multiple;
            request=request==65534?4096:request+1;
            return request;
        }
        boolean multiple(){return multiple;}
        T take(int code){return request==code?cancel():null;}
        T cancel(){
            T value=callback;
            callback=null;multiple=false;
            return value;
        }
    }
}

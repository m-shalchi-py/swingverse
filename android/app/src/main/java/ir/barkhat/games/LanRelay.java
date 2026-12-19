package ir.barkhat.games;

import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.java_websocket.WebSocket;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.handshake.ServerHandshake;
import org.java_websocket.server.WebSocketServer;
import org.json.JSONObject;
import java.net.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Explicit opt-in LAN relay for the games using the bundled RelayPeer SDK. */
public final class LanRelay {
    private static final int PORT = 18764;
    private final WebView view;
    private final Map<String, WebSocketClient> clients = new ConcurrentHashMap<>();
    private Relay server;
    private volatile String host;
    LanRelay(WebView view) { this.view = view; }
    synchronized String startHost() throws Exception {
        stop();
        Relay next=new Relay(); server=next; next.start();
        if (!next.ready.await(3,TimeUnit.SECONDS) || next.startError != null) {
            stop(); throw new IllegalStateException("سرور محلی اجرا نشد؛ دوباره تلاش کنید");
        }
        host="127.0.0.1";
        List<String> addresses=new ArrayList<>();
        for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!n.isUp() || n.isLoopback()) continue;
            for (InetAddress a : Collections.list(n.getInetAddresses()))
                if (a instanceof Inet4Address && a.isSiteLocalAddress()) addresses.add(a.getHostAddress());
        }
        return "نشانی میزبان: " + (addresses.isEmpty()?"پیدا نشد؛ هات‌اسپات را روشن کنید":android.text.TextUtils.join(" یا ",addresses));
    }
    synchronized void join(String address) {
        String[] octets = address.trim().split("\\.");
        if (octets.length != 4) throw new IllegalArgumentException("نشانی نامعتبر است");
        int[] n=new int[4];
        for(int i=0;i<4;i++) { if(!octets[i].matches("[0-9]{1,3}")) throw new IllegalArgumentException("نشانی نامعتبر است"); n[i]=Integer.parseInt(octets[i]); if(n[i]>255) throw new IllegalArgumentException("نشانی نامعتبر است"); }
        if (!(n[0]==10 || n[0]==192&&n[1]==168 || n[0]==172&&n[1]>=16&&n[1]<=31)) throw new IllegalArgumentException("فقط نشانی شبکه محلی مجاز است");
        stop(); host=address.trim();
    }
    synchronized void stop() {
        host=null;
        for(WebSocketClient c: clients.values()) c.close(); clients.clear();
        Relay old=server; server=null;
        if(old!=null) { try { old.stop(1000); } catch(Exception ignored) {} }
    }
    @JavascriptInterface public boolean enabled() { return host != null; }
    @JavascriptInterface public void open(String tag, String id) {
        if (!tag.matches("[a-z0-9]{1,40}") || !id.matches("[A-Za-z0-9_-]{1,80}") || host==null || clients.size()>=16) return;
        try {
            URI u=new URI("ws://"+host+":"+PORT+"/relay?id="+id);
            WebSocketClient c=new WebSocketClient(u) {
                @Override public void onOpen(ServerHandshake h) { event(tag,"open",""); }
                @Override public void onMessage(String m) { if(m.length()<=65536) event(tag,"message",m); }
                @Override public void onClose(int code,String reason,boolean remote) { clients.remove(tag,this); event(tag,"close",""); }
                @Override public void onError(Exception ex) { event(tag,"error",""); }
            };
            clients.put(tag,c); c.connect();
        } catch(Exception ex) { event(tag,"error",""); event(tag,"close",""); }
    }
    @JavascriptInterface public void send(String tag,String message) { WebSocketClient c=clients.get(tag); if(c!=null && c.isOpen() && message.length()<=65536) c.send(message); }
    @JavascriptInterface public void close(String tag) { WebSocketClient c=clients.remove(tag); if(c!=null)c.close(); }
    private void event(String tag,String type,String data) {
        JSONObject o=new JSONObject(); try { o.put("tag",tag); o.put("type",type); o.put("data",data); } catch(Exception ignored) {}
        view.post(() -> view.evaluateJavascript("window.dispatchEvent(new CustomEvent('barkhat-lan',{detail:"+o.toString()+"}));",null));
    }
    private static final class Peer { String id; Set<String> partners=new HashSet<>(); long since; int count; }
    private static final class Relay extends WebSocketServer {
        final CountDownLatch ready=new CountDownLatch(1);
        volatile Exception startError;
        private final Map<String,WebSocket> peers=new HashMap<>();
        private final Map<WebSocket,Peer> state=new HashMap<>();
        Relay() { super(new InetSocketAddress(PORT)); setReuseAddr(true); setConnectionLostTimeout(30); }
        private void send(WebSocket c,JSONObject o) { if(c!=null && c.isOpen()) c.send(o.toString()); }
        private JSONObject obj(String type) throws Exception { return new JSONObject().put("t",type); }
        @Override public synchronized void onOpen(WebSocket c,ClientHandshake h) {
            try {
                URI u=new URI(h.getResourceDescriptor()); Map<String,String> q=new HashMap<>();
                if(u.getRawQuery()!=null) for(String p:u.getRawQuery().split("&")){String[] x=p.split("=",2);if(x.length==2)q.put(x[0],x[1]);}
                String id=q.get("id");
                if(!c.getRemoteSocketAddress().getAddress().isSiteLocalAddress() && !c.getRemoteSocketAddress().getAddress().isLoopbackAddress()) { c.close(1008,"local networks only"); return; }
                if(!"/relay".equals(u.getPath()) || id==null || !id.matches("[A-Za-z0-9_-]{1,80}") || peers.containsKey(id) || peers.size()>=32) { c.close(1008,"rejected"); return; }
                Peer p=new Peer();p.id=id;peers.put(id,c);state.put(c,p);send(c,obj("open").put("id",id));
            }catch(Exception e){c.close(1008,"rejected");}
        }
        @Override public synchronized void onClose(WebSocket c,int code,String reason,boolean remote) {
            Peer p=state.remove(c);if(p==null)return;peers.remove(p.id);
            for(String other:p.partners){WebSocket w=peers.get(other);Peer q=state.get(w);if(q!=null)q.partners.remove(p.id);try{send(w,obj("closed").put("src",p.id));}catch(Exception ignored){}}
        }
        @Override public synchronized void onMessage(WebSocket c,String text) {
            Peer p=state.get(c); if(p==null)return;
            long now=System.currentTimeMillis(); if(now-p.since>1000){p.since=now;p.count=0;} if(text.length()>65536 || ++p.count>150){c.close(1008,"limit");return;}
            try {
                JSONObject m=new JSONObject(text);String t=m.optString("t"), dst=m.optString("dst");WebSocket w=peers.get(dst);Peer q=state.get(w);
                if(t.equals("ping")){send(c,obj("pong"));return;}
                if(t.equals("connect")){
                    if(q==null || q==p){send(c,obj("error").put("type","peer-unavailable").put("dst",dst));return;}
                    if(p.partners.size()>=16 || q.partners.size()>=16)return;
                    p.partners.add(dst);q.partners.add(p.id);send(w,obj("incoming").put("src",p.id).put("meta",m.opt("meta")));send(c,obj("connected").put("dst",dst));
                }else if(t.equals("data") && p.partners.contains(dst)) send(w,obj("data").put("src",p.id).put("d",m.opt("d")));
                else if(t.equals("close") && p.partners.remove(dst)){if(q!=null)q.partners.remove(p.id);send(w,obj("closed").put("src",p.id));}
            }catch(Exception ignored){}
        }
        @Override public void onError(WebSocket c,Exception e) { if(c==null && ready.getCount()>0){startError=e;ready.countDown();} }
        @Override public void onStart() { ready.countDown(); }
    }
}

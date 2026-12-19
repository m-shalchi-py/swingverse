package ir.barkhat.games;

import android.webkit.WebView;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ServerHandshake;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.net.URI;
import java.util.concurrent.*;
import java.util.regex.*;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LanRelayTest {
    private static class TestClient extends WebSocketClient {
        final BlockingQueue<String> messages = new LinkedBlockingQueue<>();
        TestClient(String id,String secret) throws Exception { super(new URI("ws://127.0.0.1:18764/relay?id="+id+"&key="+secret)); }
        @Override public void onOpen(ServerHandshake h) { }
        @Override public void onMessage(String message) { messages.add(message); }
        @Override public void onClose(int code,String reason,boolean remote) { }
        @Override public void onError(Exception e) { }
        JSONObject next() throws Exception { String s=messages.poll(5,TimeUnit.SECONDS); assertNotNull("missing relay message",s); return new JSONObject(s); }
    }
    @Test public void hostRelaysBetweenTwoPeersWithoutInternet() throws Exception {
        final WebView[] view=new WebView[1];
        InstrumentationRegistry.getInstrumentation().runOnMainSync(()->view[0]=new WebView(InstrumentationRegistry.getInstrumentation().getTargetContext()));
        LanRelay relay=new LanRelay(view[0]); TestClient a=null,b=null;
        try {
            String info=relay.startHost(); Matcher m=Pattern.compile("[0-9a-f]{32}").matcher(info); assertTrue(m.find());String secret=m.group();
            // The relay starts asynchronously; retry connection briefly while it binds.
            for(int i=0;i<20;i++) { a=new TestClient("host",secret); if(a.connectBlocking(1,TimeUnit.SECONDS))break; Thread.sleep(100); }
            assertTrue(a.isOpen()); assertEquals("open",a.next().getString("t"));
            b=new TestClient("guest",secret); assertTrue(b.connectBlocking(5,TimeUnit.SECONDS)); assertEquals("open",b.next().getString("t"));
            b.send("{\"t\":\"connect\",\"dst\":\"host\"}");
            assertEquals("incoming",a.next().getString("t")); assertEquals("connected",b.next().getString("t"));
            b.send("{\"t\":\"data\",\"dst\":\"host\",\"d\":{\"move\":42}}");
            assertEquals(42,a.next().getJSONObject("d").getInt("move"));
            a.send("{\"t\":\"data\",\"dst\":\"guest\",\"d\":{\"ok\":true}}");
            assertTrue(b.next().getJSONObject("d").getBoolean("ok"));
            TestClient wrong=new TestClient("intruder","00000000000000000000000000000000");
            wrong.connectBlocking(5,TimeUnit.SECONDS); Thread.sleep(300); assertFalse(wrong.isOpen()); wrong.close();
        } finally { if(a!=null)a.close();if(b!=null)b.close();relay.stop();InstrumentationRegistry.getInstrumentation().runOnMainSync(()->view[0].destroy()); }
    }
}

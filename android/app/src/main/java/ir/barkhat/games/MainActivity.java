package ir.barkhat.games;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.view.Gravity;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import androidx.annotation.NonNull;
import androidx.webkit.WebViewAssetLoader;

/** Native Android host; the game UI runs in Android WebView using bundled assets. */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private LanRelay lan;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web = new WebView(this);
        lan = new LanRelay(web);
        web.addJavascriptInterface(lan, "BarkhatLan");
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(@NonNull WebView view, @NonNull WebResourceRequest request) {
                WebResourceResponse result = loader.shouldInterceptRequest(request.getUrl());
                if (result != null) return result;
                if (HOST.equals(request.getUrl().getHost())) {
                    return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
                }
                return null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (HOST.equals(uri.getHost())) return false;
                if (request.isForMainFrame() && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) { }
                }
                return true;
            }
        });
        FrameLayout layout = new FrameLayout(this);
        layout.addView(web);
        Button network = new Button(this); network.setText("شبکه بازی"); network.setTextColor(Color.WHITE); network.setBackgroundColor(0xff353f77);
        FrameLayout.LayoutParams pos = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.LEFT);
        layout.addView(network,pos); network.setOnClickListener(v -> networkMenu());
        setContentView(layout);
        if (state == null) web.loadUrl("https://" + HOST + "/index.html");
        else web.restoreState(state);
    }
    private void networkMenu() {
        String[] options={"آنلاین اینترنتی", "ساخت سرور محلی", "اتصال به سرور محلی"};
        new AlertDialog.Builder(this).setTitle("شبکهٔ محلی: اونو و نبرد پهپادها").setItems(options,(d,which) -> {
            if(which==0){lan.stop(); Toast.makeText(this,"حالت اینترنتی فعال شد؛ بازی را دوباره باز کنید",Toast.LENGTH_LONG).show();return;}
            if(which==1){try { String info=lan.startHost(); new AlertDialog.Builder(this).setTitle("سرور محلی").setMessage("هات‌اسپات را روشن کنید و گوشی‌های دیگر را به آن وصل کنید. نشانی زیر را در اپ آنها وارد کنید؛ سپس همه بازی را دوباره باز کنند.\n\n"+info+"\n\nاین شبکه رمز جداگانه ندارد؛ فقط در هات‌اسپات خصوصی و با افراد مورد اعتماد از آن استفاده کنید.").setPositiveButton("باشه",null).show(); } catch(Exception e){ Toast.makeText(this,"ساخت سرور ناموفق بود: "+e.getMessage(),Toast.LENGTH_LONG).show(); } return; }
            LinearLayout fields=new LinearLayout(this); fields.setOrientation(LinearLayout.VERTICAL);
            EditText ip=new EditText(this); ip.setSingleLine(true); ip.setHint("نشانی IP گوشی میزبان"); fields.addView(ip);
            new AlertDialog.Builder(this).setTitle("ورود به شبکه محلی").setView(fields).setPositiveButton("اتصال",(dialog,button)->{try{lan.join(ip.getText().toString());Toast.makeText(this,"حالت محلی انتخاب شد؛ اونو یا نبرد پهپادها را دوباره باز کنید",Toast.LENGTH_LONG).show();}catch(Exception e){Toast.makeText(this,e.getMessage(),Toast.LENGTH_LONG).show();}}).setNegativeButton("انصراف",null).show();
        }).setNegativeButton("بستن",null).show();
    }
    @Override protected void onSaveInstanceState(Bundle state) { super.onSaveInstanceState(state); web.saveState(state); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() { lan.stop(); web.destroy(); super.onDestroy(); }
}

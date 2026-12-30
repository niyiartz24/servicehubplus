package com.synthaxlab.servicehubplus;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Toast;
import android.widget.FrameLayout;
import java.io.IOException;

public class MainActivity extends Activity {
    private static final String HOME = "https://app.servicehubplus.invalid/index.html";
    private WebView web;
    private PhoneBridge bridge;
    private boolean ready;
    void send(String js){if(ready&&web!=null)web.evaluateJavascript(js,null);}
    @Override public void onRequestPermissionsResult(int id,String[] names,int[] results){
        super.onRequestPermissionsResult(id,names,results);
        if(id==91)send("window.phoneReply('permission','"+(Alerts.permitted(this)?"yes":"no")+"')");
    }
    @Override protected void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);if(ready)bridge.tap(i);}
    @Override protected void onResume(){super.onResume();send("window.phoneResume()");}


    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(0xff0b0e1b);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff0b0e1b);
        root.addView(web);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
              @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets w) {
                Insets i=w.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left,i.top,i.right,i.bottom);
                return WindowInsets.CONSUMED;
              }
            });
        }
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager.getInstance().setAcceptCookie(false);
        bridge=new PhoneBridge(this);
        web.addJavascriptInterface(bridge,"HubPhone");
        web.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView v,String url){
                if(HOME.equals(url)){ready=true;bridge.tap(getIntent());}
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                if (!HOME.equals(request.getUrl().toString())) {
                    if(request.isForMainFrame())return new WebResourceResponse("text/plain","UTF-8",null);
                    return null;
                }
                try {
                    return new WebResourceResponse("text/html","UTF-8", getAssets().open("index.html"));
                } catch (IOException ex) {
                    return new WebResourceResponse("text/plain","UTF-8",null);
                }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOME.equals(u.toString())) return false;
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(u.getScheme())
                      && "checkout.paystack.com".equals(u.getHost()) && u.getUserInfo()==null && u.getPort()==-1) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,u)); }
                    catch (ActivityNotFoundException e) {
                        Toast.makeText(MainActivity.this,"Install a browser for Paystack checkout",Toast.LENGTH_LONG).show();
                    }
                }
                return true;
            }
        });
        web.loadUrl(HOME);
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.shBack && window.shBack()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                if (!"true".equals(v)) finish();
            }
        });
    }
    @Override public void onDestroy() {
        ready=false; if (web!=null) web.destroy();
        super.onDestroy();
    }
}

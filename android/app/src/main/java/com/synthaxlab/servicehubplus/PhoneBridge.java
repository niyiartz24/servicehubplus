package com.synthaxlab.servicehubplus;
import android.webkit.JavascriptInterface;
import android.content.*;
import android.provider.Settings;
import android.os.Build;
import com.google.firebase.messaging.FirebaseMessaging;
import org.json.*;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

final class PhoneBridge {
    private final MainActivity activity;
    private final SharedPreferences prefs;
    PhoneBridge(MainActivity activity){
        this.activity=activity;
        prefs=Alerts.prefs(activity);
    }
    private void reply(String tag,String value){
        activity.runOnUiThread(()->activity.send("window.phoneReply("+JSONObject.quote(tag)+","+JSONObject.quote(value)+")"));
    }
    @JavascriptInterface public void ask(){
        activity.runOnUiThread(()->{
            if(Build.VERSION.SDK_INT>=33 && !Alerts.permitted(activity))
                activity.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},91);
            else reply("permission",Alerts.permitted(activity)?"yes":"no");
        });
    }
    @JavascriptInterface public boolean sample(){return Alerts.sample(activity,false);}
    @JavascriptInterface public boolean delayed(){return AlertJob.testLater(activity);}
    @JavascriptInterface public String status(){
        synchronized(Alerts.class){
            try{
                return new JSONObject().put("failed",prefs.getBoolean("failed",false)).put("last",prefs.getLong("last",0)).put("allowed",Alerts.permitted(activity)).put("uid",prefs.getString("uid",""))
                    .put("device",prefs.getString("device","")).put("binding",prefs.getString("binding",""))
                    .put("categories",new JSONArray(prefs.getString("categories","[]"))).put("firebase",prefs.getBoolean("firebase",false)).toString();
            }catch(Exception e){return "{}";}
        }
    }
    @JavascriptInterface public void messaging(String config){
        activity.runOnUiThread(()->{
            AtomicBoolean done=new AtomicBoolean(false);
            Runnable fallback=()->{if(!done.getAndSet(true))reply("registration","");};
            try{
                if(!((HubApp)activity.getApplication()).configure(config)){fallback.run();return;}
                activity.getWindow().getDecorView().postDelayed(fallback,14000);
                FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task->{
                    if(!done.getAndSet(true))reply("registration",task.isSuccessful()?task.getResult():"");
                    else if(task.isSuccessful())Alerts.rotate(activity,task.getResult());
                });
            }catch(Exception e){fallback.run();}
        });
    }
    @JavascriptInterface public void settings(){
        activity.runOnUiThread(()->activity.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE,activity.getPackageName())));
    }
    @JavascriptInterface public String random(){return UUID.randomUUID().toString();}
    @JavascriptInterface public void clear(){Alerts.clear(activity);}
    @JavascriptInterface public boolean save(String json){
        synchronized(Alerts.class){
            try{
                JSONObject d=new JSONObject(json);
                if(!d.getString("uid").equals(prefs.getString("uid","")))Alerts.clear(activity);
                SharedPreferences.Editor e=prefs.edit().putString("uid",d.getString("uid"))
                    .putString("device",d.getString("device")).putString("binding",d.getString("binding"))
                    .putString("categories",d.getJSONArray("categories").toString()).putBoolean("firebase",d.getBoolean("firebase"));
                if(!d.isNull("config"))e.putString("config",d.getJSONObject("config").toString());else e.remove("config");
                if(!e.commit())return false;
                AlertJob.schedule(activity);
                return true;
            }catch(Exception ignored){return false;}
        }
    }
    @JavascriptInterface public void check(){
        Alerts.queue.execute(()->{Alerts.poll(activity);reply("checked","");});
    }
    void tap(Intent i){
        String key=i.getAction();
        if(key==null||!key.startsWith("open."))return;
        String value=prefs.getString(key,null);
        if(value!=null){
            prefs.edit().remove(key).apply();
            activity.send("window.phoneTap("+JSONObject.quote(value)+")");
        }
    }
}

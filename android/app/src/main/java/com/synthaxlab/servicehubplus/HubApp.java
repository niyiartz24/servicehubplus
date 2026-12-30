package com.synthaxlab.servicehubplus;
import android.app.Application;
import com.google.firebase.*;
import org.json.JSONObject;

public class HubApp extends Application {
    @Override public void onCreate(){
        super.onCreate();
        Alerts.channels(this);
        configure(Alerts.prefs(this).getString("config",""));
    }
    synchronized boolean configure(String config){
        if(config.isEmpty() || config.equals("null"))return false;
        try {
            JSONObject c = new JSONObject(config);
            if(FirebaseApp.getApps(this).isEmpty()){
                FirebaseOptions opts = new FirebaseOptions.Builder()
                        .setProjectId(c.getString("project")).setApplicationId(c.getString("appId"))
                        .setApiKey(c.getString("apiKey")).setGcmSenderId(c.getString("sender")).build();
                FirebaseApp.initializeApp(this,opts);
            }
            return c.getString("appId").equals(FirebaseApp.getInstance().getOptions().getApplicationId());
        } catch(Exception ignored){return false;}
    }
}

package com.synthaxlab.servicehubplus;
import android.app.*;
import android.app.job.JobScheduler;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.content.pm.PackageManager;
import android.media.*;
import android.graphics.Color;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

final class Alerts {
    static final ExecutorService queue=Executors.newSingleThreadExecutor();
    static final String HOST="https://servicehub-plus-free.onrender.com";
    static final String[] GROUPS={"billing","renewals","support","business","admin"};
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("alerts04",Context.MODE_PRIVATE);}
    static boolean permitted(Context c){
        return (Build.VERSION.SDK_INT<33 || c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")==PackageManager.PERMISSION_GRANTED)
           && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
    }
    static void channels(Context c){
        String[] names={"Invoices and payments","Renewals and service changes","Support messages","Business and subscription","Platform admin"};
        for(int i=0;i<GROUPS.length;i++){
            NotificationChannel n=new NotificationChannel(GROUPS[i],names[i],NotificationManager.IMPORTANCE_DEFAULT);
            n.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            n.enableVibration(true);
            n.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
            c.getSystemService(NotificationManager.class).createNotificationChannel(n);
        }
    }
    static synchronized void clear(Context c){
        prefs(c).edit().clear().commit();
        c.getSystemService(JobScheduler.class).cancel(AlertJob.ID);
        c.getSystemService(JobScheduler.class).cancel(AlertJob.ID+1);
        c.getSystemService(NotificationManager.class).cancelAll();
    }
    static boolean sample(Context c,boolean delayed){
        try{return show(c,new JSONObject().put("event","sample-"+UUID.randomUUID().toString()).put("category","business")
          .put("title",delayed?"Background test complete":"ServiceHub+ test alert"),true);}
        catch(Exception e){return false;}
    }
    static synchronized boolean show(Context c,JSONObject m,boolean sample){
        try{
            SharedPreferences p=prefs(c);
            if(!permitted(c))return false;
            String group=m.getString("category"),event=m.getString("event");
            if(!Arrays.asList(GROUPS).contains(group))return false;
            if(!sample && (!p.contains("binding")||!p.getString("binding","").equals(m.getString("binding"))
                ||!p.getString("categories","").contains("\""+group+"\"")))return false;
            JSONArray seen=new JSONArray(p.getString("seen","[]"));
            for(int i=0;i<seen.length();i++)if(event.equals(seen.getString(i)))return true;
            String ref=UUID.randomUUID().toString();
            Intent open=new Intent(c,MainActivity.class).setAction("open."+ref)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if(!sample)p.edit().putString("open."+ref,m.toString()).apply();
            PendingIntent pi=PendingIntent.getActivity(c,0,open,PendingIntent.FLAG_ONE_SHOT|PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder base=new Notification.Builder(c,group).setSmallIcon(R.drawable.ic_alert)
                .setColor(Color.rgb(105,85,235)).setContentTitle("ServiceHub+").setContentText("Open to view an update");
            Notification n=new Notification.Builder(c,group).setSmallIcon(R.drawable.ic_alert).setColor(Color.rgb(105,85,235))
                .setContentTitle(m.getString("title")).setContentText(sample?"Android alerts are working on this phone.":"Tap to open ServiceHub+")
                .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(base.build())
                .setOnlyAlertOnce(true).setAutoCancel(true).setContentIntent(pi).build();
            c.getSystemService(NotificationManager.class).notify(event,1,n);
            if(!sample){
                seen.put(event);
                if(seen.length()>250)seen.remove(0);
                JSONArray links=new JSONArray(p.getString("links","[]")).put("open."+ref);
                SharedPreferences.Editor edit=p.edit();
                if(links.length()>100)edit.remove((String)links.remove(0));
                edit.putString("links",links.toString()).putString("seen",seen.toString()).commit();
            }
            return true;
        }catch(Exception ignored){return false;}
    }
    static JSONObject post(String path,JSONObject payload) throws Exception{
        HttpURLConnection conn=(HttpURLConnection)new URL(HOST+path).openConnection();
        try{
            conn.setInstanceFollowRedirects(false);conn.setDoOutput(true);conn.setRequestMethod("POST");
            conn.setConnectTimeout(16000);conn.setReadTimeout(105000);
            conn.setRequestProperty("Content-Type","application/json");
            try(OutputStream out=conn.getOutputStream()){out.write(new JSONObject().put("p",payload).toString().getBytes("UTF-8"));}
            if(conn.getResponseCode()==403)return null;
            if(conn.getResponseCode()!=200)throw new IOException();
            StringBuilder str=new StringBuilder();
            try(BufferedReader in=new BufferedReader(new InputStreamReader(conn.getInputStream(),"UTF-8"))){
                String line;while((line=in.readLine())!=null&&str.length()<150000)str.append(line);
            }
            return new JSONObject(str.toString());
        }finally{conn.disconnect();}
    }
    static JSONObject credentials(SharedPreferences p)throws JSONException{
        return new JSONObject().put("device",p.getString("device","")).put("binding",p.getString("binding",""));
    }
    static void rotate(Context c,String token){
        SharedPreferences p=prefs(c);
        if(!p.contains("binding")||!p.contains("config"))return;
        p.edit().putString("pending",token).apply();
        queue.execute(()->poll(c));
    }
    static void poll(Context c){
        SharedPreferences p=prefs(c);
        if(!permitted(c)||!p.contains("binding"))return;
        p.edit().putBoolean("failed",true).apply();
        try {
            JSONObject body=credentials(p).put("ack",new JSONArray(p.getString("ack","[]")));
            String token=p.getString("pending","");
            if(!token.isEmpty())body.put("registration",token);
            JSONObject result=post("/phone/feed",body);
            synchronized(Alerts.class){
                if(!body.getString("binding").equals(p.getString("binding","")))return;
                if(result==null){clear(c);return;}
                JSONArray items=result.getJSONArray("items"),ack=new JSONArray();
                for(int i=0;i<items.length();i++){
                    JSONObject m=items.getJSONObject(i);
                    if(show(c,m,false))ack.put(m.getString("event"));
                }
                SharedPreferences.Editor edit=p.edit().putBoolean("failed",false).putLong("last",System.currentTimeMillis()).putString("ack",ack.toString());
                if(token.equals(p.getString("pending","")))edit.remove("pending");
                edit.commit();
            }
        }catch(Exception ignored){/* Keep acknowledgments until the next successful poll. */}
    }
}

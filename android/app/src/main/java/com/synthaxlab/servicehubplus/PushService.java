package com.synthaxlab.servicehubplus;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import org.json.JSONObject;

public class PushService extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage message) {
        Alerts.show(this,new JSONObject(message.getData()),false);
    }
    @Override public void onNewToken(String token) {
        Alerts.rotate(this,token);
    }
}

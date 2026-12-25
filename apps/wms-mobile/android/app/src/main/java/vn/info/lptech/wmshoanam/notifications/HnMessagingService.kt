package vn.info.lptech.wmshoanam.notifications

import android.Manifest
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import vn.info.lptech.wmshoanam.MainActivity
import vn.info.lptech.wmshoanam.R
import vn.info.lptech.wmshoanam.BuildConfig

object PushPayload {
 fun valid(p:JSONObject,click:Boolean=false):Boolean=try{
  NotificationPayloadPolicy.valid(p.keys().asSequence().associateWith{p.get(it)},click=click)
 }catch(_:Exception){false}
}
class HnMessagingService:FirebaseMessagingService(){
 private fun audit(code:String){if(BuildConfig.HN_NOTIFICATION_DEV_TEST)Log.i("HN_PUSH_EVENT",code)}
 override fun onNewToken(token:String){try{PushStore.rotated(this,token);PushModule.emit("HnNotificationToken",JSONObject(),true)}catch(_:Exception){/* No token or provider error is logged. */}}
 override fun onMessageReceived(message:RemoteMessage){try{
  audit("FCM_RECEIVED")
  if(!BuildConfig.HN_NOTIFICATION_DEV_TEST){audit("BUILD_DISABLED");return}
  if(!PushStore.consent(this)){audit("CONSENT_OFF");return}
  val p=JSONObject(NotificationPayloadPolicy.routing(message.data))
  if(!PushPayload.valid(p)){audit("PAYLOAD_INVALID");return}
  if(!PushStore.claim(this,p)){audit("BINDING_OR_DUPLICATE");return}
  // Foreground delivery updates the app and still posts to Android's tray.
  // A bridge lifecycle race must not suppress the system notification.
  try{PushModule.emit("HnNotificationMessage",p,true)}catch(_:Exception){}
  if(Build.VERSION.SDK_INT>=33&&ContextCompat.checkSelfPermission(this,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){audit("PERMISSION_DENIED");return}
  val manager=getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
  if(!manager.areNotificationsEnabled()){audit("NOTIFICATIONS_DISABLED");return}
  val channel=PushChannels.selected(this,create=true)
  if(channel.importance==NotificationManager.IMPORTANCE_NONE){audit("CHANNEL_BLOCKED");return}
  val intent=Intent(this,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("hn_notification_payload",p.toString())
  val pending=PendingIntent.getActivity(this,p.getString("delivery_id").hashCode(),intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  // Only canonical title/body are display fields; the Intent/bridge/store use routing-only p.
  val content = NotificationPayloadPolicy.content(message.data)

  val publicNotification = NotificationCompat.Builder(this,channel.id)
   .setSmallIcon(R.drawable.ic_notification)
   .setContentTitle(content.title)
   .setContentText(content.body)
   .build()

  val notification = NotificationCompat.Builder(this,channel.id)
   .setSmallIcon(R.drawable.ic_notification)
   .setContentTitle(content.title)
   .setContentText(content.body)
   .setStyle(NotificationCompat.BigTextStyle().bigText(content.body))
   .setPublicVersion(publicNotification)
   .setContentIntent(pending)
   .setAutoCancel(true)
   .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
   .setPriority(NotificationCompat.PRIORITY_HIGH)
   .build()

  if(!PushStore.postIfCurrent(this,p){manager.notify("hn:"+p.getString("recipient_id"),0,notification);audit("POSTED")})audit("BINDING_CHANGED_BEFORE_POST")
 }catch(_:Exception){audit("HANDLER_ERROR")}}
 companion object{
  fun acceptClick(c:Context,intent:Intent?){try{val raw=intent?.getStringExtra("hn_notification_payload")?:return;intent.removeExtra("hn_notification_payload");val p=JSONObject(raw);if(!PushPayload.valid(p,true))return;val b=JSONObject().put("registrationId",p.getString("registration_id")).put("bindingVersion",p.getString("binding_version").toLong());if(!PushStore.currentOwner(c,b))return;PushStore.click(c,p);PushModule.emit("HnNotificationClick",p,true)}catch(_:Exception){}}
 }
}

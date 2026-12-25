package vn.info.lptech.wmshoanam.notifications

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.*
import com.facebook.react.common.LifecycleState
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.util.UUID
import vn.info.lptech.wmshoanam.BuildConfig

class PushModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx){
 @Volatile private var foregroundMessageListenerReady=false
 init{active=WeakReference(this)}
 override fun invalidate(){foregroundMessageListenerReady=false;if(active?.get()===this)active=null;super.invalidate()}
 override fun getName()="HnNotificationPush"
 private fun status():String{
  if(!BuildConfig.HN_NOTIFICATION_DEV_TEST||ctx.packageName!="vn.info.lptech.wmshoanam")return "not-configured"
  val app=try{FirebaseApp.getInstance()}catch(_:Exception){return "not-configured"}
  if(app.options.projectId!="hoa-nam-scanner-devtest"||app.options.applicationId!="1:57106079765:android:5e2e41442dc487ff60ee1c")return "not-configured"
  if(GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(ctx)!=ConnectionResult.SUCCESS)return "unsupported"
  val channel=PushChannels.selected(ctx)
  if(channel.importance==NotificationManager.IMPORTANCE_NONE)return "denied"
  if(Build.VERSION.SDK_INT>=33&&ContextCompat.checkSelfPermission(ctx,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)return "default"
  val n=ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
  if(!n.areNotificationsEnabled())return "denied"
  return "granted"
 }
 @ReactMethod fun support(p:Promise){safe(p){status()}}
 private fun preferenceResult(j:JSONObject,create:Boolean=false):WritableMap {
  val channel=PushChannels.selected(ctx,create)
  return jsonMap(j.put("channelId",channel.id).put("channelImportance",channel.importance?:JSONObject.NULL))
 }
 @ReactMethod fun activatePreference(v:ReadableMap,p:Promise){safe(p){
  val result=PushStore.activatePreference(ctx,scope(v))
  preferenceResult(result,result.getBoolean("enabled"))
 }}
 @ReactMethod fun readPreference(v:ReadableMap,p:Promise){safe(p){preferenceResult(PushStore.readPreference(ctx,scope(v)))}}
 @ReactMethod fun deactivatePreference(v:ReadableMap,p:Promise){safe(p){PushStore.deactivatePreference(ctx,scope(v));null}}
 @ReactMethod fun setPreference(v:ReadableMap,p:Promise){safe(p){
  val result=PushStore.setPreference(ctx,scope(v),v.getBoolean("enabled"))
  preferenceResult(result,result.getBoolean("active")&&result.getBoolean("enabled"))
 }}
 @ReactMethod fun claimPermissionPrompt(p:Promise){safe(p){PushStore.claimPermissionPrompt(ctx)}}
 @ReactMethod fun beginPermissionPrompt(automatic:Boolean,p:Promise){
  val activity=ctx.currentActivity
  if(activity==null||activity.isFinishing||activity.isDestroyed||ctx.lifecycleState!=LifecycleState.RESUMED){
   p.reject("PUSH_ACTIVITY_NOT_READY","Chưa sẵn sàng hiển thị quyền thông báo.");return
  }
  safe(p){PushStore.beginPermissionPrompt(ctx,automatic)}
 }
 @ReactMethod fun finishPermissionPrompt(attempt:String,outcome:String,p:Promise){safe(p){
  UUID.fromString(attempt)
  require(outcome in setOf("granted","denied","never_ask_again","E_INVALID_ACTIVITY","unknown"))
  val activity=ctx.currentActivity
  val unpresented=outcome=="E_INVALID_ACTIVITY"&&Build.VERSION.SDK_INT>=33&&
   ContextCompat.checkSelfPermission(ctx,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED&&
   activity?.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)!=true
  PushStore.finishPermissionPrompt(ctx,attempt,unpresented)
 }}
 @ReactMethod fun openNotificationSettings(p:Promise){safe(p){
  val intent=if(Build.VERSION.SDK_INT>=26)Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
   .putExtra(Settings.EXTRA_APP_PACKAGE,ctx.packageName).putExtra(Settings.EXTRA_CHANNEL_ID,PushChannels.selected(ctx,true).id)
   else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+ctx.packageName))
  ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));null
 }}
 @ReactMethod fun identity(p:Promise){safe(p){jsonMap(PushStore.identity(ctx))}}
 @ReactMethod fun token(p:Promise){if(status()!="granted"){p.reject("PUSH_UNAVAILABLE","Thông báo thiết bị chưa sẵn sàng.");return};FirebaseMessaging.getInstance().token.addOnCompleteListener{t->if(t.isSuccessful){try{PushStore.rotated(ctx,t.result);p.resolve(t.result)}catch(_:Exception){p.reject("PUSH_STORAGE_FAILED","Không lưu được thông báo thiết bị.")}}else p.reject("PUSH_TOKEN_UNAVAILABLE","Chưa lấy được token thông báo.")}}
 @ReactMethod fun getBinding(p:Promise){safe(p){PushStore.binding(ctx)?.let{jsonMap(it)}}}
 @ReactMethod fun storeBinding(b:ReadableMap,p:Promise){safe(p){
  val guard=if(b.hasKey("preference"))preference(b.getMap("preference")?:error("Preference required"))else null
  PushStore.store(ctx,binding(b),guard)
 }}
 @ReactMethod fun clearBinding(b:ReadableMap,p:Promise){safe(p){PushStore.clear(ctx,binding(b))}}
 @ReactMethod fun newRequestKey(p:Promise){p.resolve(UUID.randomUUID().toString())}
 @ReactMethod fun consumeClick(p:Promise){safe(p){PushStore.consumeClick(ctx)?.let{jsonMap(it)}}}
 @ReactMethod fun readTestIntent(p:Promise){safe(p){PushStore.readTestIntent(ctx)?.let{jsonMap(it)}}}
 @ReactMethod fun storeTestIntent(v:ReadableMap,p:Promise){safe(p){val id=v.getString("requestKey")?:error("Request key required");UUID.fromString(id);val b=binding(v.getMap("binding")?:error("Binding required"));PushStore.storeTestIntent(ctx,JSONObject().put("requestKey",id).put("binding",b));null}}
 @ReactMethod fun setForegroundMessageListenerReady(ready:Boolean){foregroundMessageListenerReady=ready}
 @ReactMethod fun addListener(name:String){}
 @ReactMethod fun removeListeners(count:Int){}
 private fun scope(v:ReadableMap):PreferenceScope {
  val userId=v.getString("userId")?:error("Scope required");val sessionId=v.getString("authSessionId")?:error("Scope required")
  require(userId.isNotBlank()&&sessionId.isNotBlank()&&userId.length<=512&&sessionId.length<=512)
  return PreferenceScope(userId,sessionId)
 }
 private fun preference(v:ReadableMap):PreferenceSnapshot {
  val revision=v.getDouble("revision");require(revision>=0&&revision<=9007199254740991.0&&revision%1==0.0)
  return PreferenceSnapshot(scope(v),v.getBoolean("enabled"),revision.toLong(),v.getBoolean("active"))
 }
 private fun binding(b:ReadableMap):JSONObject{val id=b.getString("registrationId")?:error("Binding required");require(Regex("^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$").matches(id));val v=b.getDouble("bindingVersion");require(v>=1&&v<=9007199254740991.0&&v%1==0.0);return JSONObject().put("registrationId",id).put("bindingVersion",v.toLong())}
 private fun safe(p:Promise,call:()->Any?){try{p.resolve(call())}catch(_:Exception){p.reject("PUSH_STORAGE_UNAVAILABLE","Chưa đọc được cấu hình thông báo thiết bị.")}}
 companion object{
  @Volatile private var active:WeakReference<PushModule>?=null
  private fun plain(j:JSONObject):Map<String,Any?> = j.keys().asSequence().associateWith{key->val v=j.get(key);when(v){is JSONObject->plain(v);is Number->v.toDouble();JSONObject.NULL->null;else->v}}
  fun jsonMap(j:JSONObject):WritableMap=Arguments.makeNativeMap(plain(j))
  fun emit(name:String,p:JSONObject,foregroundOnly:Boolean):Boolean{val module=active?.get()?:return false;val c=module.ctx;if(!c.hasActiveReactInstance()||(foregroundOnly&&c.lifecycleState!=LifecycleState.RESUMED))return false;if(name=="HnNotificationMessage"&&!module.foregroundMessageListenerReady)return false;c.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,jsonMap(p));return true}
 }
}

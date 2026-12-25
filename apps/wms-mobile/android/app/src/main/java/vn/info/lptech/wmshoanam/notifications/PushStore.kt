package vn.info.lptech.wmshoanam.notifications

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyStore
import java.security.SecureRandom
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** App-private metadata; installation proof and pending FCM token use Keystore AES/GCM. */
object PushStore {
 private data class PromptAttempt(val id:String,val newlyClaimed:Boolean)
 private var promptAttempt:PromptAttempt?=null
 private fun prefs(c:Context)=c.getSharedPreferences("hn_push_v1",Context.MODE_PRIVATE)
 private fun key():SecretKey{val store=KeyStore.getInstance("AndroidKeyStore");store.load(null);(store.getKey("hn_push_v1",null) as? SecretKey)?.let{return it};val g=KeyGenerator.getInstance("AES","AndroidKeyStore");g.init(KeyGenParameterSpec.Builder("hn_push_v1",KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());return g.generateKey()}
 private fun encrypt(value:String):String{val cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());return Base64.encodeToString(cipher.iv+cipher.doFinal(value.toByteArray(Charsets.UTF_8)),Base64.NO_WRAP)}
 private fun decrypt(value:String):String{val bytes=Base64.decode(value,Base64.NO_WRAP);require(bytes.size>12);val cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,bytes.copyOfRange(0,12)));return String(cipher.doFinal(bytes.copyOfRange(12,bytes.size)),Charsets.UTF_8)}
 private fun commit(edit:android.content.SharedPreferences.Editor){check(edit.commit()){"Notification storage unavailable"}}
 @Synchronized fun identity(c:Context):JSONObject{val p=prefs(c);val stored=p.getString("identity",null);if(stored!=null)return JSONObject(decrypt(stored));val bytes=ByteArray(32);SecureRandom().nextBytes(bytes);val i=JSONObject().put("installationId",UUID.randomUUID().toString()).put("proof",Base64.encodeToString(bytes,Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING));commit(p.edit().putString("identity",encrypt(i.toString())));return i}
 @Synchronized fun binding(c:Context):JSONObject?=prefs(c).getString("binding",null)?.let{JSONObject(it)}
 fun matches(a:JSONObject?,b:JSONObject):Boolean=a!=null&&a.optString("registrationId")==b.optString("registrationId")&&a.optLong("bindingVersion")==b.optLong("bindingVersion")
 private fun scope(j:JSONObject)=PreferenceScope(j.getString("userId"),j.getString("authSessionId"))
 private fun scopeJson(s:PreferenceScope)=JSONObject().put("userId",s.userId).put("authSessionId",s.authSessionId)
 private fun marker(j:JSONObject)=PreferenceBinding(j.getString("registrationId"),j.getLong("bindingVersion"))
 private fun state(c:Context):PreferenceState {
  val p=prefs(c)
  val j=p.getString("preference_state_v1",null)?.let{JSONObject(it)}?:JSONObject()
  val choices=j.optJSONObject("choices")?:JSONObject()
  return PreferenceState(
   choices=choices.keys().asSequence().associateWith{choices.getBoolean(it)},
   activeScope=j.optJSONObject("activeScope")?.let{scope(it)},
   revision=j.optLong("revision",0),migrationDone=j.optBoolean("migrationDone",false),
   legacyConsent=p.getBoolean("consent",false),deliveryEnabled=p.getBoolean("consent",false),
   binding=binding(c)?.let{marker(it)},bindingOwner=j.optJSONObject("bindingOwner")?.let{scope(it)},
   clearedVersion=p.getLong("cleared_version",0),promptClaimed=j.optBoolean("promptClaimed",false),
  )
 }
 private fun persist(c:Context,s:PreferenceState,bindingAccepted:Boolean=false) {
  val j=JSONObject().put("choices",JSONObject(s.choices)).put("revision",s.revision)
   .put("migrationDone",s.migrationDone).put("promptClaimed",s.promptClaimed)
  s.activeScope?.let{j.put("activeScope",scopeJson(it))}
  s.bindingOwner?.let{j.put("bindingOwner",scopeJson(it))}
  val edit=prefs(c).edit().putString("preference_state_v1",j.toString())
   .putBoolean("consent",s.deliveryEnabled).putLong("cleared_version",s.clearedVersion)
  if(s.binding==null)edit.remove("binding") else edit.putString("binding",JSONObject()
   .put("registrationId",s.binding.registrationId).put("bindingVersion",s.binding.version).toString())
  if(bindingAccepted)edit.putBoolean("pending_token_sync",false)
  commit(edit)
 }
 private fun snapshot(s:PreferenceSnapshot)=scopeJson(s.scope).put("enabled",s.enabled)
  .put("revision",s.revision).put("active",s.active)
 @Synchronized fun activatePreference(c:Context,scope:PreferenceScope):JSONObject {
  val before=state(c);val after=NotificationPreferencePolicy.activate(before,scope)
  if(after!=before)persist(c,after)
  return snapshot(NotificationPreferencePolicy.read(after,scope))
 }
 @Synchronized fun readPreference(c:Context,scope:PreferenceScope):JSONObject = snapshot(NotificationPreferencePolicy.read(state(c),scope))
 @Synchronized fun deactivatePreference(c:Context,scope:PreferenceScope) {
  val before=state(c);val after=NotificationPreferencePolicy.deactivate(before,scope)
  if(after!=before)persist(c,after)
 }
 @Synchronized fun setPreference(c:Context,scope:PreferenceScope,enabled:Boolean):JSONObject {
  val before=state(c);val after=NotificationPreferencePolicy.set(before,scope,enabled)
  if(after!=before)persist(c,after)
  return snapshot(NotificationPreferencePolicy.read(after,scope))
 }
 @Synchronized fun claimPermissionPrompt(c:Context):Boolean {
  val result=NotificationPreferencePolicy.claimPrompt(state(c));if(result.accepted)persist(c,result.state)
  return result.accepted
 }
 @Synchronized fun beginPermissionPrompt(c:Context,automatic:Boolean):String? {
  if(promptAttempt!=null)return null
  val result=NotificationPreferencePolicy.claimPrompt(state(c))
  if(automatic&&!result.accepted)return null
  if(result.accepted)persist(c,result.state)
  val attempt=PromptAttempt(UUID.randomUUID().toString(),result.accepted)
  promptAttempt=attempt
  return attempt.id
 }
 @Synchronized fun finishPermissionPrompt(c:Context,id:String,unpresented:Boolean):Boolean {
  val attempt=promptAttempt?:return false
  if(attempt.id!=id)return false
  if(unpresented&&attempt.newlyClaimed){
   val result=NotificationPreferencePolicy.releaseUnpresentedPrompt(state(c),ownsNewClaim=true)
   if(result.accepted)persist(c,result.state)
  }
  promptAttempt=null
  return true
 }
 @Synchronized fun store(c:Context,b:JSONObject,preference:PreferenceSnapshot?=null):Boolean {
  val result=NotificationPreferencePolicy.store(state(c),marker(b),preference)
  if(result.accepted)persist(c,result.state,true)
  return result.accepted
 }
 @Synchronized fun clear(c:Context,b:JSONObject):Boolean {
  val result=NotificationPreferencePolicy.clear(state(c),marker(b));if(result.accepted)persist(c,result.state)
  return result.accepted
 }
 @Synchronized fun rotated(c:Context,token:String){commit(prefs(c).edit().putString("pending_token",encrypt(token)).putBoolean("pending_token_sync",true))}
 private fun deliveryAllowed(s:PreferenceState)=s.deliveryEnabled&&s.binding!=null&&
  (s.activeScope==null||s.bindingOwner==s.activeScope&&NotificationPreferencePolicy.read(s,s.activeScope).enabled)
 @Synchronized fun consent(c:Context):Boolean=deliveryAllowed(state(c))
 @Synchronized fun currentOwner(c:Context,b:JSONObject):Boolean {
  return NotificationPreferencePolicy.ownsBinding(state(c),marker(b))
 }
 // Recheck inside the same monitor as OFF/scope changes, immediately around posting.
 @Synchronized fun postIfCurrent(c:Context,p:JSONObject,post:()->Unit):Boolean {
  val s=state(c);if(!deliveryAllowed(s)||s.binding!=PreferenceBinding(p.getString("registration_id"),p.getString("binding_version").toLong()))return false
  post();return true
 }
 @Synchronized fun claim(c:Context,p:JSONObject):Boolean{val b=JSONObject().put("registrationId",p.getString("registration_id")).put("bindingVersion",p.getString("binding_version").toLong());if(!consent(c)||!currentOwner(c,b))return false;val prefs=prefs(c);val now=System.currentTimeMillis();val key="seen:"+p.getString("delivery_id");if(prefs.contains(key))return false;val e=prefs.edit();prefs.all.forEach{(k,v)->if(k.startsWith("seen:")&&v is Long&&v<=now)e.remove(k)};commit(e.putLong(key,java.time.OffsetDateTime.parse(p.getString("expires_at")).toInstant().toEpochMilli()));return true}
 @Synchronized fun click(c:Context,p:JSONObject){commit(prefs(c).edit().putString("click",p.toString()))}
 @Synchronized fun consumeClick(c:Context):JSONObject?{val p=prefs(c);val value=p.getString("click",null);commit(p.edit().remove("click"));return value?.let{JSONObject(it)}}
 @Synchronized fun readTestIntent(c:Context):JSONObject?=prefs(c).getString("test_intent",null)?.let{JSONObject(it)}
 @Synchronized fun storeTestIntent(c:Context,v:JSONObject){commit(prefs(c).edit().putString("test_intent",v.toString()))}
}

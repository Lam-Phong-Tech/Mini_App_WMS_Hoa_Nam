package vn.info.lptech.wmshoanam.notifications

import java.time.OffsetDateTime

/** Canonical display text is optional and never an input to owner/routing identity. */
object NotificationPayloadPolicy {
 data class Content(val title:String,val body:String)
 val generic = Content("Thông báo WMS", "Bạn có thông báo mới từ hệ thống kho.")
 private val uuid=Regex("^[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")
 private val hidden=Regex("[\\x00-\\x08\\x0b\\x0c\\x0e-\\x1f\\x7f-\\x9f\\u202a-\\u202e\\u2066-\\u2069]")

 /** Existing detailed legacy packets retain their old JS validation contract. */
 fun routing(p:Map<String,Any?>):Map<String,Any?> =
  if(p["contract"]=="notification-delivery-v1")p.filterKeys{it!="title"&&it!="body"} else p.toMap()

 private fun display(v:Any?,limit:Int):String? {
  if(v !is String)return null
  val cleaned=hidden.replace(v.trim(),"")
  if(cleaned.isBlank())return null
  val text=String(cleaned.toByteArray(Charsets.UTF_8),Charsets.UTF_8)
  if(text.toByteArray(Charsets.UTF_8).size<=limit)return text
  val out=StringBuilder();var used=0;var index=0
  val budget=limit-"…".toByteArray(Charsets.UTF_8).size
  while(index<text.length){
   val point=text.codePointAt(index)
   val next=String(Character.toChars(point));val bytes=next.toByteArray(Charsets.UTF_8).size
   if(used+bytes>budget)break
   out.append(next);used+=bytes;index+=Character.charCount(point)
  }
  return out.append("…").toString()
 }

 @Suppress("UNUSED_PARAMETER")
 fun content(p:Map<String,Any?>,fallbackTitle:String?=null,fallbackBody:String?=null):Content = Content(
  display(p["title"],256)?:generic.title,
  display(p["body"],2048)?:generic.body,
 )

 fun valid(p: Map<String, Any?>, now: Long = System.currentTimeMillis(), click: Boolean = false): Boolean = try {
  val requiredKeys = listOf("delivery_id", "recipient_id", "registration_id", "binding_version", "expires_at")
  val hasRequired = requiredKeys.all { p[it] is String && (p[it] as String).isNotEmpty() }
  if (!hasRequired) false
  else {
   val deliveryId = p["delivery_id"] as String
   val recipientId = p["recipient_id"] as String
   val registrationId = p["registration_id"] as String
   val bindingVersion = p["binding_version"] as String
   val expiresAt = p["expires_at"] as String
   uuid.matches(deliveryId) &&
   uuid.matches(recipientId) &&
   uuid.matches(registrationId) &&
   Regex("^[1-9][0-9]*$").matches(bindingVersion) &&
   bindingVersion.toLong() <= 9007199254740991L &&
   Regex("T.*(?:Z|[+-][0-9][0-9]:[0-9][0-9])$").containsMatchIn(expiresAt) &&
   OffsetDateTime.parse(expiresAt).toInstant().toEpochMilli().let { click || it > now }
  }
 } catch (_: Exception) { false }
}

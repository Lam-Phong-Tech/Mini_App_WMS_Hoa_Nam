package vn.info.lptech.wmshoanam.notifications

import org.junit.Assert.*
import org.junit.Test

class NotificationDisplayContentTest {
 private val route = mapOf<String,Any?>(
  "contract" to "notification-delivery-v1",
  "delivery_id" to "11111111-1111-4111-8111-111111111111",
  "recipient_id" to "22222222-2222-4222-8222-222222222222",
  "registration_id" to "33333333-3333-4333-8333-333333333333",
  "binding_version" to "23", "expires_at" to "2099-01-01T00:00:00Z",
 )

 @Test fun canonicalDisplayTextPreservesVietnameseNewlinesAndPlainPunctuation() {
  val title = "Phiếu xuất PX-001 đã ghi sổ"
  val body = "Nội dung nghiệp vụ được lưu.\nTiếng Việt 😊 <mã gốc>."
  val content = NotificationPayloadPolicy.content(route + mapOf("title" to title,"body" to body))
  assertEquals(title,content.title)
  assertEquals(body,content.body)
 }

 @Test fun missingCanonicalFieldsUseNeutralFallbackWithoutInventingDocumentOrWarehouse() {
  val content = NotificationPayloadPolicy.content(route + mapOf(
   "doc_no" to "FAKE-DOC", "warehouse_name" to "FAKE-WAREHOUSE", "actor_name" to "FAKE-ACTOR",
  ),"SDK title is not this data-only contract","SDK body")
  assertEquals("Thông báo WMS",content.title)
  assertEquals("Bạn có thông báo mới từ hệ thống kho.",content.body)
 }

 @Test fun longRealFieldsStayRealAndTruncateOnUtf8Boundaries() {
  val content = NotificationPayloadPolicy.content(route + mapOf(
   "title" to "Nghiệp vụ 😊 ".repeat(100),
   "body" to "Dữ liệu thật 😊\n".repeat(600),
  ))
  assertTrue(content.title.startsWith("Nghiệp vụ 😊"))
  assertTrue(content.body.startsWith("Dữ liệu thật 😊"))
  assertTrue(content.body.toByteArray(Charsets.UTF_8).size > 1000)
  assertTrue(content.title.toByteArray(Charsets.UTF_8).size <= 256)
  assertTrue(content.body.toByteArray(Charsets.UTF_8).size <= 2048)
  assertTrue(content.title.endsWith("…"))
  assertTrue(content.body.endsWith("…"))
  assertFalse(content.title.contains('\uFFFD'))
  assertFalse(content.body.contains('\uFFFD'))
 }

 @Test fun displayOnlyFieldsNeverEnterRoutingAndDoNotAlterIdentityOrTtlChecks() {
  val packet = route + mapOf("title" to "Thực", "body" to "Nội dung thực")
  val splitter = NotificationPayloadPolicy::class.java.methods.find { it.name == "routing" }
  assertNotNull("Native display/routing boundary must exist",splitter)
  @Suppress("UNCHECKED_CAST")
  val routed = splitter!!.invoke(NotificationPayloadPolicy,packet) as Map<String,Any?>
  assertEquals(route,routed)
  assertTrue(NotificationPayloadPolicy.valid(routed,now=0))
  assertFalse(NotificationPayloadPolicy.valid(routed + ("binding_version" to "0"),now=0))
  assertFalse(NotificationPayloadPolicy.valid(routed + ("recipient_id" to "foreign-not-uuid"),now=0))
  assertFalse(NotificationPayloadPolicy.valid(routed + ("expires_at" to "2000-01-01T00:00:00Z")))
  assertTrue(NotificationPayloadPolicy.valid(routed + ("expires_at" to "2000-01-01T00:00:00Z"),click=true))
 }

 @Test fun splitDoesNotHideUnrecognizedRoutingFieldsFromTheStrictJsParser() {
  val packet = route + mapOf("title" to "Thực", "body" to "Nội dung thực", "deep_link" to "https://foreign.invalid")
  val routed = NotificationPayloadPolicy.routing(packet)
  assertFalse(routed.containsKey("title"))
  assertFalse(routed.containsKey("body"))
  assertEquals("https://foreign.invalid",routed["deep_link"])
  assertEquals(route + ("deep_link" to "https://foreign.invalid"),routed)
 }

 @Test fun olderDetailedContractStillReachesItsExistingJsContentValidation() {
  val legacy = route + mapOf("contract" to "notification-push-content-v1", "title" to "Tên thực", "body" to "Nội dung thực")
  assertEquals(legacy,NotificationPayloadPolicy.routing(legacy))
 }
}

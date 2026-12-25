package vn.info.lptech.wmshoanam.notifications

import org.junit.Assert.assertEquals
import org.junit.Test

class NotificationChannelPolicyTest {
 private val untouched = LegacyChannelFacts(importance = 3)
 @Test fun freshInstallAndUntouchedDefaultChannelUseHeadsUpChannel() {
  assertEquals("hn_operations_v2", NotificationChannelPolicy.choose(33, null))
  assertEquals("hn_operations_v2", NotificationChannelPolicy.choose(26, null))
  assertEquals("hn_operations_v2", NotificationChannelPolicy.choose(33, untouched))
  assertEquals("hn_operations_v2", NotificationChannelPolicy.choose(30, untouched))
 }
 @Test fun blockedQuietOrCustomizedLegacyChannelIsNeverBypassed() {
  listOf(
   untouched.copy(importance = 0), untouched.copy(importance = 1),
   untouched.copy(importance = 2), untouched.copy(importance = 4),
   untouched.copy(userSetImportance = true), untouched.copy(userSetSound = true),
   untouched.copy(defaultSound = false), untouched.copy(vibration = true),
   untouched.copy(lights = true), untouched.copy(bypassDnd = true),
   untouched.copy(showBadge = false), untouched.copy(defaultVisibility = false),
   untouched.copy(grouped = true),
  ).forEach { assertEquals("hn_operations_v1", NotificationChannelPolicy.choose(33, it)) }
 }
 @Test fun incompleteOverrideInspectionPreservesExistingChannel() {
  assertEquals("hn_operations_v1", NotificationChannelPolicy.choose(26, untouched))
  assertEquals("hn_operations_v1", NotificationChannelPolicy.choose(28, untouched))
  assertEquals("hn_operations_v1", NotificationChannelPolicy.choose(29, untouched))
 }
}

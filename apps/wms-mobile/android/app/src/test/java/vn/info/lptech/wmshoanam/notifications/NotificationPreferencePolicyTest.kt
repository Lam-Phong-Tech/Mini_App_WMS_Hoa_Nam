package vn.info.lptech.wmshoanam.notifications

import org.junit.Assert.*
import org.junit.Test

class NotificationPreferencePolicyTest {
 private val a = PreferenceScope("actor-a", "family-a")
 private val next = PreferenceScope("actor-a", "family-next")
 private val b = PreferenceScope("actor-b", "family-b")
 private val binding = PreferenceBinding("registration-a", 5)

 @Test fun unchosenAccountDefaultsOnAndActivationDoesNotAdmitOldDelivery() {
  val state = NotificationPreferencePolicy.activate(PreferenceState(), a)
  assertTrue(NotificationPreferencePolicy.read(state, a).enabled)
  assertTrue(NotificationPreferencePolicy.read(state, a).active)
  assertEquals(1L, state.revision)
  assertFalse(state.deliveryEnabled)
  assertEquals(state, NotificationPreferencePolicy.activate(state, a))
 }

 @Test fun migrationHonorsExplicitLegacyOffOnlyForFirstAccount() {
  val legacy = PreferenceState(legacyConsent = false, clearedVersion = 4)
  val first = NotificationPreferencePolicy.activate(legacy, a)
  assertFalse(NotificationPreferencePolicy.read(first, a).enabled)
  val second = NotificationPreferencePolicy.activate(first, b)
  assertTrue(NotificationPreferencePolicy.read(second, b).enabled)
  val restored = NotificationPreferencePolicy.activate(second, next)
  assertFalse(NotificationPreferencePolicy.read(restored, next).enabled)
  assertTrue(NotificationPreferencePolicy.read(
   NotificationPreferencePolicy.activate(PreferenceState(legacyConsent = true), a), a).enabled)
 }

 @Test fun readingAnInactiveScopeNeitherActivatesNorMigratesIt() {
  val state = PreferenceState(legacyConsent = false, clearedVersion = 4)
  val read = NotificationPreferencePolicy.read(state, a)
  assertFalse(read.active)
  assertFalse(read.enabled)
  assertEquals(0L, read.revision)
  assertFalse(state.migrationDone)
  assertNull(state.activeScope)
 }

 @Test fun offRejectsLateBindingAndOnlyExplicitOnAllowsCurrentSnapshot() {
  val active = NotificationPreferencePolicy.activate(PreferenceState(), a)
  val snapshot = NotificationPreferencePolicy.read(active, a)
  val admitted = NotificationPreferencePolicy.store(active, binding, snapshot)
  assertTrue(admitted.accepted)
  assertTrue(admitted.state.deliveryEnabled)
  val off = NotificationPreferencePolicy.set(admitted.state, a, false)
  assertFalse(off.deliveryEnabled)
  assertEquals(2L, off.revision)
  val late = NotificationPreferencePolicy.store(off, binding.copy(version = 6), snapshot)
  assertFalse(late.accepted)
  assertEquals(off, late.state)
  val on = NotificationPreferencePolicy.set(off, a, true)
  assertFalse(on.deliveryEnabled)
  assertTrue(NotificationPreferencePolicy.store(on, binding, NotificationPreferencePolicy.read(on, a)).accepted)
 }

 @Test fun actorAndFamilySwitchesInvalidateSnapshotsAndStaleChoices() {
  val active = NotificationPreferencePolicy.activate(PreferenceState(), a)
  val old = NotificationPreferencePolicy.read(active, a)
  val owned = NotificationPreferencePolicy.store(active, binding, old).state
  val switched = NotificationPreferencePolicy.activate(owned, next)
  assertFalse(switched.deliveryEnabled)
  assertEquals(2L, switched.revision)
  assertFalse(NotificationPreferencePolicy.store(switched, binding, old).accepted)
  assertEquals(switched, NotificationPreferencePolicy.set(switched, a, false))
  assertTrue(NotificationPreferencePolicy.read(switched, next).enabled)
  val other = NotificationPreferencePolicy.activate(switched, b)
  assertFalse(NotificationPreferencePolicy.store(other, binding, NotificationPreferencePolicy.read(switched, next)).accepted)
  assertEquals(other, NotificationPreferencePolicy.set(other, next, false))
 }

 @Test fun bindingMustRespectRevisionScopeMonotonicityAndClearTombstone() {
  val active = NotificationPreferencePolicy.activate(PreferenceState(), a)
  assertFalse(NotificationPreferencePolicy.store(active, binding, null).accepted)
  val snapshot = NotificationPreferencePolicy.read(active, a)
  assertFalse(NotificationPreferencePolicy.store(active, binding, snapshot.copy(active = false)).accepted)
  assertFalse(NotificationPreferencePolicy.store(active, binding, snapshot.copy(enabled = false)).accepted)
  assertFalse(NotificationPreferencePolicy.store(active, binding, snapshot.copy(revision = 0)).accepted)
  val owned = NotificationPreferencePolicy.store(active, binding, snapshot).state
  assertFalse(NotificationPreferencePolicy.store(owned, binding.copy(registrationId = "other"), snapshot).accepted)
  assertFalse(NotificationPreferencePolicy.store(owned, binding.copy(version = 4), snapshot).accepted)
  val cleared = NotificationPreferencePolicy.clear(owned, binding)
  assertTrue(cleared.accepted)
  assertEquals(2L, cleared.state.revision)
  assertFalse(cleared.state.deliveryEnabled)
  assertNull(cleared.state.binding)
  assertFalse(NotificationPreferencePolicy.store(cleared.state, binding, NotificationPreferencePolicy.read(cleared.state, a)).accepted)
  assertTrue(NotificationPreferencePolicy.store(cleared.state, binding.copy(version = 6), NotificationPreferencePolicy.read(cleared.state, a)).accepted)
 }

 @Test fun oldOwnerClearCannotAlterNewOwnerRevisionOrConsent() {
  val active = NotificationPreferencePolicy.activate(PreferenceState(), a)
  val owned = NotificationPreferencePolicy.store(active, binding, NotificationPreferencePolicy.read(active, a)).state
  val switched = NotificationPreferencePolicy.activate(owned, b)
  assertFalse(NotificationPreferencePolicy.store(switched, binding, NotificationPreferencePolicy.read(switched, b)).accepted)
  val staleClear = NotificationPreferencePolicy.clear(switched, binding)
  assertFalse(staleClear.accepted)
  assertEquals(switched, staleClear.state)
  val current = NotificationPreferencePolicy.store(switched, binding.copy(version = 6), NotificationPreferencePolicy.read(switched, b)).state
  assertFalse(NotificationPreferencePolicy.clear(current, binding).accepted)
  assertTrue(current.deliveryEnabled)
 }

 @Test fun verifiedFirstMigrationCanPublishLegacyMarkerWithUnknownOwner() {
  val legacy = PreferenceState(legacyConsent = true, deliveryEnabled = true, binding = binding)
  val active = NotificationPreferencePolicy.activate(legacy, a)
  assertFalse(active.deliveryEnabled)
  val published = NotificationPreferencePolicy.store(active, binding, NotificationPreferencePolicy.read(active, a))
  assertTrue(published.accepted)
  assertEquals(a, published.state.bindingOwner)
  assertTrue(published.state.deliveryEnabled)
 }

 @Test fun deactivationGatesDeliveryWhilePreservingChoiceAndBindingForVerifiedRebind() {
  val active = NotificationPreferencePolicy.activate(PreferenceState(), a)
  val owned = NotificationPreferencePolicy.store(active, binding, NotificationPreferencePolicy.read(active, a)).state
  val deactivated = NotificationPreferencePolicy.deactivate(owned, a)
  assertTrue(NotificationPreferencePolicy.ownsBinding(owned, binding))
  assertFalse(NotificationPreferencePolicy.ownsBinding(deactivated, binding))
  assertNull(deactivated.activeScope)
  assertFalse(deactivated.deliveryEnabled)
  assertEquals(2L, deactivated.revision)
  assertEquals(binding, deactivated.binding)
  assertEquals(a, deactivated.bindingOwner)
  assertTrue(NotificationPreferencePolicy.read(deactivated, a).enabled)
  assertFalse(NotificationPreferencePolicy.read(deactivated, a).active)
  assertFalse(NotificationPreferencePolicy.store(deactivated, binding, NotificationPreferencePolicy.read(owned, a)).accepted)
  val resumed = NotificationPreferencePolicy.activate(deactivated, a)
  assertFalse(resumed.deliveryEnabled)
  assertTrue(NotificationPreferencePolicy.store(resumed, binding, NotificationPreferencePolicy.read(resumed, a)).accepted)
  val off = NotificationPreferencePolicy.set(resumed, a, false)
  val offDeactivated = NotificationPreferencePolicy.deactivate(off, a)
  assertFalse(NotificationPreferencePolicy.read(offDeactivated, a).enabled)
  assertFalse(NotificationPreferencePolicy.read(NotificationPreferencePolicy.activate(offDeactivated, next), next).enabled)
 }

 @Test fun staleScopeDeactivationCannotChangeNewOwnersRevisionOrConsent() {
  val active = NotificationPreferencePolicy.activate(PreferenceState(), a)
  val current = NotificationPreferencePolicy.activate(active, b)
  val owned = NotificationPreferencePolicy.store(current, binding, NotificationPreferencePolicy.read(current, b)).state
  assertEquals(owned, NotificationPreferencePolicy.deactivate(owned, a))
  assertTrue(owned.deliveryEnabled)
  val deactivated = NotificationPreferencePolicy.deactivate(owned, b)
  assertEquals(deactivated, NotificationPreferencePolicy.deactivate(deactivated, b))
 }

 @Test fun legacyOwnerFallbackEndsOncePreferenceScopesHaveBeenMigrated() {
  val legacy = PreferenceState(binding = binding, legacyConsent = true, deliveryEnabled = true)
  assertTrue(NotificationPreferencePolicy.ownsBinding(legacy, binding))
  assertFalse(NotificationPreferencePolicy.ownsBinding(legacy.copy(migrationDone = true), binding))
 }

 @Test fun promptClaimIsPersistedAndOnlyFirstAutomaticAttemptIsAllowed() {
  val first = NotificationPreferencePolicy.claimPrompt(PreferenceState())
  assertTrue(first.accepted)
  assertTrue(first.state.promptClaimed)
  val second = NotificationPreferencePolicy.claimPrompt(first.state)
  assertFalse(second.accepted)
  assertEquals(first.state, second.state)
 }
}

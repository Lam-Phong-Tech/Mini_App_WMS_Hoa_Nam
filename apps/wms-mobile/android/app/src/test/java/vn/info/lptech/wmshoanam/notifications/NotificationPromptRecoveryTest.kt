package vn.info.lptech.wmshoanam.notifications

import org.junit.Assert.*
import org.junit.Test

class NotificationPromptRecoveryTest {
 @Test fun unpresentedNewOwnedClaimCanRetryWithoutChangingDeliveryOrAccountState() {
  val owner = PreferenceScope("fixture-actor", "fixture-family")
  val before = PreferenceState(choices = mapOf(owner.userId to false), activeScope = owner,
   revision = 7, migrationDone = true, binding = PreferenceBinding("fixture-registration", 3),
   bindingOwner = owner, clearedVersion = 2)
  val claimed = NotificationPreferencePolicy.claimPrompt(before).state
  val recovered = NotificationPreferencePolicy.releaseUnpresentedPrompt(claimed, ownsNewClaim = true)
  assertTrue(recovered.accepted)
  assertEquals(before, recovered.state)
  assertTrue(NotificationPreferencePolicy.claimPrompt(recovered.state).accepted)
 }

 @Test fun legacyOrUnownedAttemptCannotClearAnExistingClaim() {
  val before = PreferenceState(promptClaimed = true, revision = 4)
  val recovered = NotificationPreferencePolicy.releaseUnpresentedPrompt(before, ownsNewClaim = false)
  assertFalse(recovered.accepted)
  assertEquals(before, recovered.state)
 }

 @Test fun terminalClaimSurvivesAccountAndAuthFamilyTransitions() {
  val claimed = NotificationPreferencePolicy.claimPrompt(PreferenceState()).state
  val first = NotificationPreferencePolicy.activate(claimed, PreferenceScope("fixture-a", "family-a"))
  val next = NotificationPreferencePolicy.activate(first, PreferenceScope("fixture-a", "family-b"))
  val other = NotificationPreferencePolicy.activate(next, PreferenceScope("fixture-b", "family-c"))
  assertTrue(other.promptClaimed)
  assertFalse(NotificationPreferencePolicy.claimPrompt(other).accepted)
 }
}

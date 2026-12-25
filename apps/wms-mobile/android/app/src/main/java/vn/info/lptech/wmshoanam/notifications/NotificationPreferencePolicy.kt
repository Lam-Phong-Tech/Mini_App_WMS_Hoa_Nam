package vn.info.lptech.wmshoanam.notifications

data class PreferenceScope(val userId: String, val authSessionId: String)
data class PreferenceBinding(val registrationId: String, val version: Long)
data class PreferenceSnapshot(val scope: PreferenceScope, val enabled: Boolean, val revision: Long, val active: Boolean)
data class PreferenceState(
 val choices: Map<String, Boolean> = emptyMap(),
 val activeScope: PreferenceScope? = null,
 val revision: Long = 0,
 val migrationDone: Boolean = false,
 val legacyConsent: Boolean = false,
 val deliveryEnabled: Boolean = false,
 val binding: PreferenceBinding? = null,
 val bindingOwner: PreferenceScope? = null,
 val clearedVersion: Long = 0,
 val promptClaimed: Boolean = false,
)
data class PreferenceTransition(val state: PreferenceState, val accepted: Boolean)

object NotificationPreferencePolicy {
 private fun nextRevision(state: PreferenceState): Long {
  check(state.revision in 0 until 9007199254740991L) { "Notification revision unavailable" }
  return state.revision + 1
 }
 private fun choice(state: PreferenceState, userId: String): Boolean = state.choices[userId]
  ?: (state.migrationDone || state.legacyConsent || state.clearedVersion == 0L)

 fun read(state: PreferenceState, scope: PreferenceScope) =
  PreferenceSnapshot(scope, choice(state, scope.userId), state.revision, state.activeScope == scope)

 fun activate(state: PreferenceState, scope: PreferenceScope): PreferenceState {
  val enabled = choice(state, scope.userId)
  val changed = state.activeScope != scope
  return state.copy(
   choices = state.choices + (scope.userId to enabled),
   activeScope = scope,
   revision = if (changed) nextRevision(state) else state.revision,
   migrationDone = true,
   deliveryEnabled = if (changed) false else state.deliveryEnabled && enabled,
  )
 }

 fun set(state: PreferenceState, scope: PreferenceScope, enabled: Boolean): PreferenceState {
  if (state.activeScope != scope || choice(state, scope.userId) == enabled) return state
  return state.copy(choices = state.choices + (scope.userId to enabled),
   revision = nextRevision(state), deliveryEnabled = false)
 }

 fun deactivate(state: PreferenceState, scope: PreferenceScope): PreferenceState =
  if(state.activeScope != scope) state else state.copy(activeScope = null,
   revision = nextRevision(state), deliveryEnabled = false)
 fun ownsBinding(state: PreferenceState, binding: PreferenceBinding): Boolean =
  state.binding == binding && (if(state.activeScope == null) !state.migrationDone else state.bindingOwner == state.activeScope)

 fun store(state: PreferenceState, binding: PreferenceBinding, preference: PreferenceSnapshot?): PreferenceTransition {
  val scope = state.activeScope
  if (scope != null) {
   if (preference == null || !preference.active || !preference.enabled || preference.scope != scope ||
    preference.revision != state.revision || !choice(state, scope.userId)) return PreferenceTransition(state, false)
  } else if (preference != null || state.migrationDone) return PreferenceTransition(state, false)
  val previous = state.binding
  if (binding.version <= state.clearedVersion ||
   (binding == previous && state.bindingOwner != null && state.bindingOwner != scope) ||
   (previous != null && binding.version <= previous.version && binding != previous)) return PreferenceTransition(state, false)
  return PreferenceTransition(state.copy(binding = binding, bindingOwner = scope,
   deliveryEnabled = true, legacyConsent = true), true)
 }

 fun clear(state: PreferenceState, binding: PreferenceBinding): PreferenceTransition {
  if (state.binding != binding || (state.activeScope != null && state.bindingOwner != state.activeScope))
   return PreferenceTransition(state, false)
  return PreferenceTransition(state.copy(binding = null, bindingOwner = null,
   clearedVersion = maxOf(state.clearedVersion, binding.version), revision = nextRevision(state),
   deliveryEnabled = false, legacyConsent = false), true)
 }

 fun claimPrompt(state: PreferenceState): PreferenceTransition = if (state.promptClaimed)
  PreferenceTransition(state, false) else PreferenceTransition(state.copy(promptClaimed = true), true)

 // Only a newly owned attempt proven not to have been presented can release.
 // Legacy claims and completed/unknown outcomes are never reset here.
 fun releaseUnpresentedPrompt(state: PreferenceState, ownsNewClaim: Boolean): PreferenceTransition =
  if (!ownsNewClaim || !state.promptClaimed) PreferenceTransition(state, false)
  else PreferenceTransition(state.copy(promptClaimed = false), true)
}

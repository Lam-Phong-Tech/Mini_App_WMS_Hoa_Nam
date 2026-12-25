package vn.info.lptech.wmshoanam.notifications

data class LegacyChannelFacts(
 val importance: Int,
 val userSetImportance: Boolean = false,
 val userSetSound: Boolean = false,
 val defaultSound: Boolean = true,
 val vibration: Boolean = false,
 val lights: Boolean = false,
 val bypassDnd: Boolean = false,
 val showBadge: Boolean = true,
 val defaultVisibility: Boolean = true,
 val grouped: Boolean = false,
)

object NotificationChannelPolicy {
 const val LEGACY_ID = "hn_operations_v1"
 const val HEADS_UP_ID = "hn_operations_v2"
 fun choose(sdk: Int, legacy: LegacyChannelFacts?): String {
  if (legacy == null) return HEADS_UP_ID
  val untouched = sdk >= 30 && legacy.importance == 3 && !legacy.userSetImportance &&
   !legacy.userSetSound && legacy.defaultSound && !legacy.vibration && !legacy.lights &&
   !legacy.bypassDnd && legacy.showBadge && legacy.defaultVisibility && !legacy.grouped
  return if (untouched) HEADS_UP_ID else LEGACY_ID
 }
}

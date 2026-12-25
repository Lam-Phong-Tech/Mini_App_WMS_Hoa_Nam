package vn.info.lptech.wmshoanam.notifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build

/** Read and posting share selection. Existing channel settings are never rewritten. */
object PushChannels {
 data class Selected(val id: String, val importance: Int?)

 fun selected(c: Context, create: Boolean = false): Selected {
  if (Build.VERSION.SDK_INT < 26) return Selected(NotificationChannelPolicy.HEADS_UP_ID, null)
  val manager = c.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
  val old = manager.getNotificationChannel(NotificationChannelPolicy.LEGACY_ID)
  val defaults = NotificationChannel(NotificationChannelPolicy.LEGACY_ID, "Thông báo nghiệp vụ", NotificationManager.IMPORTANCE_DEFAULT)
  val facts = old?.let {
   LegacyChannelFacts(
    importance = it.importance,
    userSetImportance = Build.VERSION.SDK_INT >= 29 && it.hasUserSetImportance(),
    userSetSound = Build.VERSION.SDK_INT >= 30 && it.hasUserSetSound(),
    defaultSound = it.sound == defaults.sound && it.audioAttributes == defaults.audioAttributes,
    vibration = it.shouldVibrate() || it.vibrationPattern != null,
    lights = it.shouldShowLights() || it.lightColor != defaults.lightColor,
    bypassDnd = it.canBypassDnd(),
    showBadge = it.canShowBadge(),
    defaultVisibility = it.lockscreenVisibility == defaults.lockscreenVisibility,
    grouped = it.group != null,
   )
  }
  val id = NotificationChannelPolicy.choose(Build.VERSION.SDK_INT, facts)
  var current = manager.getNotificationChannel(id)
  if (create && current == null) {
   manager.createNotificationChannel(NotificationChannel(id, "Thông báo nghiệp vụ", NotificationManager.IMPORTANCE_HIGH))
   current = manager.getNotificationChannel(id)
  }
  return Selected(id, current?.importance)
 }
}

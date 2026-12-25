package vn.info.lptech.wmshoanam.security

internal fun rejectUnreadableRefresh(
  original: Exception,
  cleanup: () -> Unit,
  reject: (Exception) -> Unit,
) {
  try { cleanup() } catch (_: Exception) {
    // Cleanup failure must not replace the original read error.
  }
  reject(original)
}

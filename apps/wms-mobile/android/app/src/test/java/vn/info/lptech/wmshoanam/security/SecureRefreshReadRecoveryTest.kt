package vn.info.lptech.wmshoanam.security

import org.junit.Assert.*
import org.junit.Test

/** Pure failure-path tests, not Android Keystore or device acceptance. */
class SecureRefreshReadRecoveryTest {
  @Test fun throwingReadAndCleanupRejectOnceWithTheOriginalReadError() {
    val original = IllegalStateException("fixture read failure")
    val cleanupFailure = IllegalStateException("fixture cleanup failure")
    val rejected = mutableListOf<Exception>()
    var cleanupCalls = 0
    val escaped = runCatching {
      try { throw original } catch (error: Exception) {
        rejectUnreadableRefresh(error, { cleanupCalls++; throw cleanupFailure }, { rejected.add(it) })
      }
    }.exceptionOrNull()
    assertEquals(1, cleanupCalls)
    assertEquals(1, rejected.size)
    assertSame(original, rejected.single())
    assertNull(escaped)
  }

  @Test fun successfulTokenCleanupPreservesOtherPreferencesAndBusinessWork() {
    val original = IllegalStateException("fixture unreadable ciphertext")
    val preferences = mutableMapOf("refresh_token.v1" to "unreadable", "unrelated" to "retained")
    val businessWork = mapOf("work-shift.start.pending" to "original UNKNOWN", "draft" to "original body")
    val retainedWork = businessWork.toMap()
    val rejected = mutableListOf<Exception>()
    var cleanupCalls = 0
    rejectUnreadableRefresh(original, {
      cleanupCalls++
      preferences.remove("refresh_token.v1")
    }, { rejected.add(it) })
    assertEquals(1, cleanupCalls)
    assertEquals(mapOf("unrelated" to "retained"), preferences)
    assertEquals(retainedWork, businessWork)
    assertEquals(1, rejected.size)
    assertSame(original, rejected.single())
  }

  @Test fun cleanupFailureBeforeRemovalDoesNotClearTheStoredCredential() {
    val original = IllegalStateException("fixture read failure")
    val preferences = mutableMapOf("refresh_token.v1" to "original ciphertext", "unrelated" to "retained")
    val retained = preferences.toMap()
    val rejected = mutableListOf<Exception>()
    val escaped = runCatching {
      rejectUnreadableRefresh(original, { throw IllegalStateException("fixture storage unavailable") }, { rejected.add(it) })
    }.exceptionOrNull()
    assertNull(escaped)
    assertEquals(retained, preferences)
    assertEquals(1, rejected.size)
    assertSame(original, rejected.single())
  }

  @Test fun fatalCleanupErrorsAreNotSwallowed() {
    val fatal = LinkageError("fixture fatal native error")
    val rejected = mutableListOf<Exception>()
    val escaped = runCatching {
      rejectUnreadableRefresh(IllegalStateException("read"), { throw fatal }, { rejected.add(it) })
    }.exceptionOrNull()
    assertSame(fatal, escaped)
    assertTrue(rejected.isEmpty())
  }

  @Test fun rejectionCallbackFailureIsNotSwallowedOrRetried() {
    val original = IllegalStateException("read")
    val callbackFailure = IllegalStateException("fixture bridge rejection failure")
    var cleanupCalls = 0
    var rejectCalls = 0
    val escaped = runCatching {
      rejectUnreadableRefresh(original, { cleanupCalls++ }, {
        rejectCalls++
        assertSame(original, it)
        throw callbackFailure
      })
    }.exceptionOrNull()
    assertSame(callbackFailure, escaped)
    assertEquals(1, cleanupCalls)
    assertEquals(1, rejectCalls)
  }
}

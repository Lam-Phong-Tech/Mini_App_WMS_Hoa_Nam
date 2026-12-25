package vn.info.lptech.wmshoanam.clipboard

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Chỉ ghi vào clipboard khi người dùng bấm sao chép; không đọc clipboard. */
class ClipboardModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context) {
  override fun getName(): String = "WmsClipboard"

  @ReactMethod
  fun copyIdentifier(value: String, promise: Promise) {
    try {
      val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      clipboard.setPrimaryClip(ClipData.newPlainText("Mã Hoa Nam", value))
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("CLIPBOARD_UNAVAILABLE", "Không thể sao chép mã.", error)
    }
  }
}

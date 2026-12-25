package vn.info.lptech.wmshoanam.scan

import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/** Reads only the selected local image; no HTTP, image persistence or logging. */
class ImageQrScannerModule(context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()
  @Volatile private var disposed = false

  override fun getName() = "HNImageQrScanner"

  @ReactMethod
  fun decode(value: String, promise: Promise) {
    val uri = Uri.parse(value)
    val local = when (uri.scheme?.lowercase(Locale.ROOT)) {
      "file" -> uri.authority.isNullOrEmpty() &&
        uri.path?.startsWith("/") == true && uri.query == null && uri.fragment == null
      "content" -> !uri.authority.isNullOrBlank() && !uri.path.isNullOrBlank()
      else -> false
    }
    if (!local || disposed) {
      reject(promise)
      return
    }
    try {
      // File IO and bitmap preparation must not run on the UI/native-module thread.
      worker.execute {
        var scanner: BarcodeScanner? = null
        try {
          if (disposed) {
            reject(promise)
          } else {
            val image = InputImage.fromFilePath(reactApplicationContext, uri)
            val activeScanner = BarcodeScanning.getClient()
            scanner = activeScanner
            activeScanner.process(image).addOnCompleteListener { task ->
              try {
                if (disposed || !task.isSuccessful) {
                  reject(promise)
                } else {
                  val result = Arguments.createArray()
                  // Return actual raw data only. JS applies Web's first-nonblank rule.
                  for (barcode in task.result) {
                    val raw = barcode.rawValue ?: continue
                    result.pushMap(Arguments.createMap().apply {
                      putString("rawValue", raw)
                      putString("format", formatName(barcode.format))
                    })
                  }
                  promise.resolve(result)
                }
              } finally {
                activeScanner.close()
              }
            }
          }
        } catch (_: Exception) {
          scanner?.close()
          reject(promise)
        }
      }
    } catch (_: RejectedExecutionException) {
      reject(promise)
    }
  }

  private fun reject(promise: Promise) {
    // Do not forward exceptions/URIs or include image data in bridge errors.
    promise.reject("IMAGE_QR_DECODE_FAILED", "Không đọc được QR/Barcode trong ảnh.")
  }

  override fun invalidate() {
    disposed = true
    worker.shutdown()
    super.invalidate()
  }

  private fun formatName(format: Int): String = when (format) {
    Barcode.FORMAT_QR_CODE -> "qr_code"
    Barcode.FORMAT_CODE_128 -> "code_128"
    Barcode.FORMAT_CODE_39 -> "code_39"
    Barcode.FORMAT_CODE_93 -> "code_93"
    Barcode.FORMAT_CODABAR -> "codabar"
    Barcode.FORMAT_DATA_MATRIX -> "data_matrix"
    Barcode.FORMAT_EAN_13 -> "ean_13"
    Barcode.FORMAT_EAN_8 -> "ean_8"
    Barcode.FORMAT_ITF -> "itf"
    Barcode.FORMAT_UPC_A -> "upc_a"
    Barcode.FORMAT_UPC_E -> "upc_e"
    Barcode.FORMAT_PDF417 -> "pdf417"
    Barcode.FORMAT_AZTEC -> "aztec"
    else -> "UNKNOWN"
  }
}

package vn.info.lptech.wmshoanam

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.common.assets.ReactFontManager
import vn.info.lptech.wmshoanam.clipboard.ClipboardPackage
import vn.info.lptech.wmshoanam.notifications.PushPackage
import vn.info.lptech.wmshoanam.security.SecureSessionPackage
import vn.info.lptech.wmshoanam.documents.P12DocumentsPackage
import vn.info.lptech.wmshoanam.recovery.P14RecoveryEntropyPackage
import vn.info.lptech.wmshoanam.scan.ImageQrScannerPackage

class MainApplication : Application(), ReactApplication {

  override fun attachBaseContext(base: android.content.Context) {
    val override = android.content.res.Configuration(base.resources.configuration)
    override.fontScale = 1.0f
    val context = base.createConfigurationContext(override)
    super.attachBaseContext(context)
  }

  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    val fixedConfig = android.content.res.Configuration(newConfig).apply { fontScale = 1.0f }
    super.onConfigurationChanged(fixedConfig)
  }

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      // Debug APK reads Metro; release APK keeps developer support disabled.
      useDevSupport = BuildConfig.DEBUG,
      packageList =
        PackageList(this).packages.apply {
          add(ClipboardPackage())
          add(PushPackage())
          // Refresh token tách khỏi MMKV, mã hoá bằng Android Keystore.
          add(SecureSessionPackage())
          add(P12DocumentsPackage())
          add(P14RecoveryEntropyPackage())
          add(ImageQrScannerPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // Isolated PDF service must never initialize React Native or session storage.
    val isolated = if (android.os.Build.VERSION.SDK_INT >= 28) android.os.Process.isIsolated()
      else !android.os.Process.isApplicationUid(android.os.Process.myUid())
    if (isolated || android.os.Process.myUid() != applicationInfo.uid) return
    ReactFontManager.getInstance().addCustomFont(this, "Inter", R.font.inter)
    loadReactNative(this)
  }
}

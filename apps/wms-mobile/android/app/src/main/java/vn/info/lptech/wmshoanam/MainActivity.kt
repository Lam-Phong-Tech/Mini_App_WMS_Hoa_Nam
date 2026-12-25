package vn.info.lptech.wmshoanam

import android.os.Bundle
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import vn.info.lptech.wmshoanam.notifications.HnMessagingService
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory

class MainActivity : ReactActivity() {

  override fun attachBaseContext(newBase: android.content.Context) {
    val override = android.content.res.Configuration(newBase.resources.configuration)
    override.fontScale = 1.0f
    val context = newBase.createConfigurationContext(override)
    super.attachBaseContext(context)
  }

  override fun applyOverrideConfiguration(overrideConfiguration: android.content.res.Configuration?) {
    if (overrideConfiguration != null) {
      overrideConfiguration.fontScale = 1.0f
    }
    super.applyOverrideConfiguration(overrideConfiguration)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    // Screens owns its native fragments. Install its restoration factory
    // before FragmentActivity restores saved state after process death.
    supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()
    requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    super.onCreate(savedInstanceState)
    HnMessagingService.acceptClick(this,intent)
  }
  override fun onConfigurationChanged(newConfig: Configuration) {
    // Handle a live OS font change without remounting the current form/owner.
    val fixedConfig = Configuration(newConfig).apply { fontScale = 1.0f }
    super.onConfigurationChanged(fixedConfig)
  }
  override fun onNewIntent(intent:Intent){super.onNewIntent(intent);setIntent(intent);HnMessagingService.acceptClick(this,intent)}

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "WmsMobile"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}

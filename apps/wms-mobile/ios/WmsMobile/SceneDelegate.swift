import UIKit
import React
import React_RCTAppDelegate

// UIKit owns the window scene. The process-level React factory is retained by
// AppDelegate and starts once for this app's single scene, including on iOS 27.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let appDelegate = UIApplication.shared.delegate as? AppDelegate,
          let factory = appDelegate.reactNativeFactory else { return }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    // Preserve compatibility with native presentation helpers that also consult
    // UIApplicationDelegate.window; both properties refer to this one window.
    appDelegate.window = window
    factory.startReactNative(
      withModuleName: "WmsMobile",
      in: window,
      launchOptions: appDelegate.initialLaunchOptions
    )
    window.makeKeyAndVisible()
  }
}

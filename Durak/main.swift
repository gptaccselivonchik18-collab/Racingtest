import UIKit
import WebKit
class Delegate: UIResponder, UIApplicationDelegate {
 var window: UIWindow?
 func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey:Any]?) -> Bool {
  let win = UIWindow(frame: UIScreen.main.bounds)
  let vc = UIViewController()
  vc.view.backgroundColor = UIColor(red:0.03,green:0.09,blue:0.13,alpha:1)
  let cfg = WKWebViewConfiguration()
  cfg.allowsInlineMediaPlayback = true
  let web = WKWebView(frame:.zero,configuration:cfg)
  web.translatesAutoresizingMaskIntoConstraints = false
  vc.view.addSubview(web)
  let g = vc.view.safeAreaLayoutGuide
  NSLayoutConstraint.activate([web.topAnchor.constraint(equalTo:g.topAnchor),web.bottomAnchor.constraint(equalTo:g.bottomAnchor),web.leadingAnchor.constraint(equalTo:g.leadingAnchor),web.trailingAnchor.constraint(equalTo:g.trailingAnchor)])
  win.rootViewController = vc
  window = win
  win.makeKeyAndVisible()
  let file = Bundle.main.url(forResource:"index",withExtension:"html")!
  web.loadFileURL(file,allowingReadAccessTo:file.deletingLastPathComponent())
  return true
 }
}
UIApplicationMain(CommandLine.argc,CommandLine.unsafeArgv,nil,NSStringFromClass(Delegate.self))

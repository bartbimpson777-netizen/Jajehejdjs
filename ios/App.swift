import UIKit
import WebKit

@main
final class RiftApp: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let w = UIWindow(frame: UIScreen.main.bounds)
        w.rootViewController = GameController()
        w.makeKeyAndVisible()
        window = w
        return true
    }
    func applicationDidBecomeActive(_ application: UIApplication) {
        application.isIdleTimerDisabled = true
    }
    func applicationWillResignActive(_ application: UIApplication) {
        application.isIdleTimerDisabled = false
        (window?.rootViewController as? GameController)?.pauseGame()
    }
}

final class GameController: UIViewController, WKNavigationDelegate, WKScriptMessageHandler {
    private var browser: WKWebView!
    private let haptic = UIImpactFeedbackGenerator(style: .light)

    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.allowsInlineMediaPlayback = true
        configuration.userContentController.add(self, name: "impact")
        browser = WKWebView(frame: .zero, configuration: configuration)
        browser.navigationDelegate = self
        browser.isOpaque = false
        browser.backgroundColor = .black
        browser.scrollView.contentInsetAdjustmentBehavior = .never
        browser.scrollView.isScrollEnabled = false
        browser.scrollView.bounces = false
        browser.isMultipleTouchEnabled = true
        view = browser
        openGame()
    }

    private func openGame() {
        guard let file = Bundle.main.url(forResource: "index", withExtension: "html") else {
            fatalError("Missing game bundle")
        }
        browser.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
    }

    func pauseGame() {
        browser?.evaluateJavaScript("window.dispatchEvent(new Event('blur'))")
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { openGame() }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.request.url?.isFileURL == true ? .allow : .cancel)
    }
    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.name == "impact" else { return }
        haptic.impactOccurred(intensity: 0.6)
        haptic.prepare()
    }
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
}

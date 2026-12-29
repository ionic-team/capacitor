import Capacitor
import Testing
import WebKit

@MainActor
struct WebViewDelegationNotificationsTests {
    private let error = NSError(domain: "WebViewDelegationNotificationsTests", code: 1)

    @Test func postsWhenNavigationStarts() async {
        await expectNotification(.capacitorWebViewNavigationStarted) { handler, webView in
            handler.webView(webView, didStartProvisionalNavigation: nil)
        }
    }

    @Test func postsWhenNavigationFinishes() async {
        await expectNotification(.capacitorWebViewNavigationFinished) { handler, webView in
            handler.webView(webView, didFinish: nil)
        }
    }

    @Test func postsErrorWhenNavigationFails() async {
        await expectNotification(.capacitorWebViewNavigationFailed, error: error) { handler, webView in
            handler.webView(webView, didFail: nil, withError: error)
        }
    }

    @Test func postsErrorWhenProvisionalNavigationFails() async {
        await expectNotification(.capacitorWebViewNavigationProvisionalFailed, error: error) { handler, webView in
            handler.webView(webView, didFailProvisionalNavigation: nil, withError: error)
        }
    }

    @Test func postsWhenWebContentProcessTerminates() async {
        await expectNotification(.capacitorWebViewTerminated) { handler, webView in
            handler.webViewWebContentProcessDidTerminate(webView)
        }
    }

    @Test func objectiveCNamesMatchSwiftNames() {
        #expect(NSNotification.capacitorWebViewNavigationStarted == .capacitorWebViewNavigationStarted)
        #expect(NSNotification.capacitorWebViewNavigationFinished == .capacitorWebViewNavigationFinished)
        #expect(NSNotification.capacitorWebViewNavigationFailed == .capacitorWebViewNavigationFailed)
        #expect(NSNotification.capacitorWebViewNavigationProvisionalFailed == .capacitorWebViewNavigationProvisionalFailed)
        #expect(NSNotification.capacitorWebViewTerminated == .capacitorWebViewTerminated)
    }

    private func expectNotification(
        _ name: Notification.Name,
        error: NSError? = nil,
        trigger: (WebViewDelegationHandler, WKWebView) -> Void
    ) async {
        let webView = WKWebView()
        let handler = WebViewDelegationHandler()
        defer { handler.cleanUp() }

        // Confirmation counts deliveries before the synchronous trigger returns.
        await confirmation("\(name.rawValue)") { received in
            let observer = NotificationCenter.default.addObserver(forName: name, object: webView, queue: nil) { notification in
                #expect(notification.object as? WKWebView === webView)
                if let error {
                    #expect(notification.userInfo?.count == 1)
                    #expect(notification.userInfo?["error"] as? NSError == error)
                } else {
                    #expect(notification.userInfo == nil)
                }
                received()
            }
            defer { NotificationCenter.default.removeObserver(observer) }
            trigger(handler, webView)
        }
    }
}

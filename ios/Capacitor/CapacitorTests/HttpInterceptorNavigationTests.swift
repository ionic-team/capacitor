import WebKit
import XCTest

@testable import Capacitor

// WKSecurityOrigin's init is unavailable, so each stub origin is its own subclass made with +new,
// and like StubFrameInfo it is never freed.
private class AppOrigin: WKSecurityOrigin {
    override var `protocol`: String { "capacitor" }
    override var host: String { "localhost" }
    override var port: Int { 0 }
}

private class AppOtherPortOrigin: AppOrigin {
    override var port: Int { 8080 }
}

private class CrossOrigin: WKSecurityOrigin {
    override var `protocol`: String { "https" }
    override var host: String { "evil.example" }
    override var port: Int { 0 }
}

private class CrossHttpOrigin: CrossOrigin {
    override var `protocol`: String { "http" }
}

enum StubOrigin {
    static let app = make(AppOrigin.self)
    static let appOtherPort = make(AppOtherPortOrigin.self)
    static let cross = make(CrossOrigin.self)
    static let crossHttp = make(CrossHttpOrigin.self)

    private static func make(_ type: WKSecurityOrigin.Type) -> WKSecurityOrigin {
        // swiftlint:disable:next force_cast
        (type as AnyObject).perform(NSSelectorFromString("new")).takeRetainedValue() as! WKSecurityOrigin
    }
}

class StubFrameInfo: WKFrameInfo {
    private let stubbedIsMainFrame: Bool
    private let stubbedOrigin: WKSecurityOrigin
    override var isMainFrame: Bool { stubbedIsMainFrame }
    override var securityOrigin: WKSecurityOrigin { stubbedOrigin }

    private init(isMainFrame: Bool, origin: WKSecurityOrigin) {
        self.stubbedIsMainFrame = isMainFrame
        self.stubbedOrigin = origin
        super.init()
    }

    // WKFrameInfo has no public initializer, so super.init() leaves WebKit's internal state
    // unset and -[WKFrameInfo dealloc] then dereferences garbage. Keeping instances alive
    // for the process avoids ever deallocating them.
    static let subframe = StubFrameInfo(isMainFrame: false, origin: StubOrigin.app)
    static let main = StubFrameInfo(isMainFrame: true, origin: StubOrigin.app)
    static let crossOriginMain = StubFrameInfo(isMainFrame: true, origin: StubOrigin.cross)
}

private class StubNavigationAction: WKNavigationAction {
    private let stubbedRequest: URLRequest
    private let stubbedTargetFrame: WKFrameInfo?
    init(url: String, subframe: Bool = false) {
        self.stubbedRequest = URLRequest(url: URL(string: url)!)
        self.stubbedTargetFrame = subframe ? StubFrameInfo.subframe : nil
        super.init()
    }
    override var request: URLRequest { stubbedRequest }
    override var targetFrame: WKFrameInfo? { stubbedTargetFrame }
}

// The proxy path shares the app's origin, so the origin guard alone would allow it.
class HttpInterceptorNavigationTests: XCTestCase {
    private var bridge: MockBridge!
    private var handler: WebViewDelegationHandler!
    private let webView = WKWebView()

    override func setUp() {
        super.setUp()
        let descriptor = InstanceDescriptor()
        handler = WebViewDelegationHandler()
        bridge = MockBridge(
            with: InstanceConfiguration(with: descriptor, isDebug: true),
            delegate: MockBridgeViewController(),
            cordovaConfiguration: descriptor.cordovaConfiguration,
            assetHandler: MockAssetHandler(router: CapacitorRouter()),
            delegationHandler: handler
        )
    }

    private func policy(for url: String) -> WKNavigationActionPolicy {
        var decision: WKNavigationActionPolicy?
        handler.webView(webView, decidePolicyFor: StubNavigationAction(url: url)) { decision = $0 }
        return decision!
    }

    func testBlocksNavigationToInterceptorPath() {
        let interceptorURL = "capacitor://localhost\(CapacitorBridge.httpInterceptorStartIdentifier)?u=https://example.com/payload.html"
        XCTAssertEqual(policy(for: interceptorURL), .cancel)
    }

    // decidePolicyFor also fires for subframes, and a same-origin iframe gets the bridge too.
    func testBlocksSubframeNavigationToInterceptorPath() {
        let interceptorURL = "capacitor://localhost\(CapacitorBridge.httpInterceptorStartIdentifier)?u=https://example.com/payload.html"
        var decision: WKNavigationActionPolicy?
        handler.webView(webView, decidePolicyFor: StubNavigationAction(url: interceptorURL, subframe: true)) { decision = $0 }
        XCTAssertEqual(decision, .cancel)
    }

    func testAllowsInAppNavigation() {
        XCTAssertEqual(policy(for: "capacitor://localhost/index.html"), .allow)
    }
}

// Hosted app: look-alike URLs used to pass the string prefix check against server.url.
class ApplicationNavigationTests: XCTestCase {
    private var bridge: MockBridge!
    private var handler: WebViewDelegationHandler!
    private let webView = WKWebView()

    override func setUp() {
        super.setUp()
        let descriptor = InstanceDescriptor()
        descriptor.serverURL = "https://apphost.example"
        handler = WebViewDelegationHandler()
        bridge = MockBridge(
            with: InstanceConfiguration(with: descriptor, isDebug: true),
            delegate: MockBridgeViewController(),
            cordovaConfiguration: descriptor.cordovaConfiguration,
            assetHandler: MockAssetHandler(router: CapacitorRouter()),
            delegationHandler: handler
        )
    }

    private func policy(for url: String) -> WKNavigationActionPolicy {
        var decision: WKNavigationActionPolicy?
        handler.webView(webView, decidePolicyFor: StubNavigationAction(url: url)) { decision = $0 }
        return decision!
    }

    func testAllowsServerURLNavigation() {
        XCTAssertEqual(policy(for: "https://apphost.example/page"), .allow)
        XCTAssertEqual(policy(for: "https://APPHOST.example/page"), .allow)
    }

    // The old prefix match counted the port, so another port on the server host stays outside the app.
    func testMatchesServerURLPort() {
        XCTAssertEqual(policy(for: "https://apphost.example:8443/page"), .cancel)
        XCTAssertEqual(policy(for: "https://apphost.example:443/page"), .allow)
    }

    func testBlocksLookAlikeHost() {
        XCTAssertEqual(policy(for: "https://apphost.example.evil.com/"), .cancel)
    }

    func testBlocksUserInfoURL() {
        XCTAssertEqual(policy(for: "https://apphost.example@evil.com/"), .cancel)
        XCTAssertEqual(policy(for: "https://user:pass@apphost.example/"), .cancel)
    }
}

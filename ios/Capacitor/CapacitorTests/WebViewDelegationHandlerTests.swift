import JavaScriptCore
import UIKit
import WebKit
import XCTest

@testable import Capacitor

private class StubScriptMessage: WKScriptMessage {
    private let stubbedBody: Any
    private let stubbedFrameInfo: WKFrameInfo
    private static var retained: [StubScriptMessage] = []

    private init(body: Any, frameInfo: WKFrameInfo) {
        self.stubbedBody = body
        self.stubbedFrameInfo = frameInfo
        super.init()
    }

    static func make(body: Any, isMainFrame: Bool) -> StubScriptMessage {
        make(body: body, frameInfo: isMainFrame ? StubFrameInfo.main : StubFrameInfo.subframe)
    }

    static func make(body: Any, frameInfo: WKFrameInfo) -> StubScriptMessage {
        let message = StubScriptMessage(body: body, frameInfo: frameInfo)
        retained.append(message)
        return message
    }

    override var body: Any { stubbedBody }
    override var frameInfo: WKFrameInfo { stubbedFrameInfo }
}

private class RecordingBridgeViewController: CAPBridgeViewController {
    var presentedControllers: [UIViewController] = []

    override func present(_ viewControllerToPresent: UIViewController, animated flag: Bool, completion: (() -> Void)? = nil) {
        presentedControllers.append(viewControllerToPresent)
        completion?()
    }
}

// 8.x has no call interceptors, so record what reaches handleJSCall instead.
private class RecordingBridge: MockBridge {
    var calls: [JSCall] = []

    override func handleJSCall(call: JSCall) {
        calls.append(call)
    }
}

class WebViewDelegationHandlerTests: XCTestCase {
    private var bridge: RecordingBridge!
    private var handler: WebViewDelegationHandler!
    private var viewController: RecordingBridgeViewController?
    private let webView = WKWebView()

    override func setUp() {
        super.setUp()
        // Cookies on, so the cookie tests exercise the frame and origin checks rather than the config.
        setUpBridge(pluginConfigurations: ["CapacitorCookies": ["enabled": true]])
    }

    private func setUpBridge(pluginConfigurations: [String: Any], allowNavigation: [String] = []) {
        let descriptor = InstanceDescriptor()
        descriptor.pluginConfigurations = pluginConfigurations
        descriptor.allowedNavigationHostnames = allowNavigation
        handler = WebViewDelegationHandler()
        let vc = RecordingBridgeViewController()
        viewController = vc
        bridge = RecordingBridge(
            with: InstanceConfiguration(with: descriptor, isDebug: true),
            delegate: vc,
            cordovaConfiguration: descriptor.cordovaConfiguration,
            assetHandler: MockAssetHandler(router: CapacitorRouter()),
            delegationHandler: handler
        )
    }

    func testSubframeScriptMessageIsIgnored() {

        let message = StubScriptMessage.make(body: ["type": "message", "pluginId": "Test", "methodName": "test", "callbackId": "1"], isMainFrame: false)
        handler.userContentController(handler.contentController, didReceive: message)

        XCTAssertTrue(bridge.calls.isEmpty)
    }

    func testMainFrameScriptMessageIsDispatched() {

        let message = StubScriptMessage.make(body: ["type": "message", "pluginId": "Test", "methodName": "test", "callbackId": "1"], isMainFrame: true)
        handler.userContentController(handler.contentController, didReceive: message)

        XCTAssertEqual(bridge.calls.first?.pluginId, "Test")
    }

    func testCrossOriginScriptMessageIsIgnored() {

        let message = StubScriptMessage.make(body: ["type": "message", "pluginId": "Test", "methodName": "test", "callbackId": "1"], frameInfo: StubFrameInfo.crossOriginMain)
        handler.userContentController(handler.contentController, didReceive: message)

        XCTAssertTrue(bridge.calls.isEmpty)
    }

    func testAllowNavigationOriginScriptMessageIsDispatched() {
        setUpBridge(pluginConfigurations: [:], allowNavigation: ["evil.example"])

        let message = StubScriptMessage.make(body: ["type": "message", "pluginId": "Test", "methodName": "test", "callbackId": "1"], frameInfo: StubFrameInfo.crossOriginMain)
        handler.userContentController(handler.contentController, didReceive: message)

        XCTAssertEqual(bridge.calls.first?.pluginId, "Test")
    }

    func testCrossOriginPromptDoesNotInvokeCookiesBridge() {
        var completionCalled = false
        handler.webView(
            webView,
            runJavaScriptTextInputPanelWithPrompt: #"{"type":"CapacitorCookies.get"}"#,
            defaultText: nil,
            initiatedByFrame: StubFrameInfo.crossOriginMain
        ) { _ in
            completionCalled = true
        }

        XCTAssertFalse(completionCalled)
        XCTAssertEqual(viewController?.presentedControllers.count, 1)
    }

    func testCookiePromptIsIgnoredUnlessCapacitorCookiesIsEnabled() {
        for config in [[:], ["enabled": true, "disabled": true]] {
            setUpBridge(pluginConfigurations: ["CapacitorCookies": config])
            var completionCalled = false
            handler.webView(
                webView,
                runJavaScriptTextInputPanelWithPrompt: #"{"type":"CapacitorCookies.get"}"#,
                defaultText: nil,
                initiatedByFrame: StubFrameInfo.main
            ) { _ in
                completionCalled = true
            }

            XCTAssertFalse(completionCalled, "\(config)")
            XCTAssertEqual(viewController?.presentedControllers.count, 1, "\(config)")
        }
    }

    // The 8.x JS asks these at startup through the same prompt, whatever the cookie config.
    func testConfigPromptsAreAnsweredWhenCookiesAreOff() {
        setUpBridge(pluginConfigurations: [:])
        var results: [String?] = []
        for type in ["CapacitorCookies.isEnabled", "CapacitorHttp"] {
            handler.webView(
                webView,
                runJavaScriptTextInputPanelWithPrompt: #"{"type":"\#(type)"}"#,
                defaultText: nil,
                initiatedByFrame: StubFrameInfo.main
            ) { results.append($0) }
        }

        XCTAssertEqual(results, ["false", "false"])
        XCTAssertEqual(viewController?.presentedControllers.count, 0)
    }

    func testTrustMatchesAppPortAndRequiresHttpsForAllowNavigation() {
        setUpBridge(pluginConfigurations: [:], allowNavigation: ["evil.example"])

        XCTAssertTrue(handler.isTrusted(StubOrigin.app))
        XCTAssertFalse(handler.isTrusted(StubOrigin.appOtherPort))
        XCTAssertTrue(handler.isTrusted(StubOrigin.cross))
        XCTAssertFalse(handler.isTrusted(StubOrigin.crossHttp))
    }

    func testMediaCaptureIsGrantedOnlyToTrustedOrigins() {
        var decisions: [WKPermissionDecision] = []
        for frame in [StubFrameInfo.main, StubFrameInfo.crossOriginMain] {
            handler.webView(webView, requestMediaCapturePermissionFor: frame.securityOrigin, initiatedByFrame: frame, type: .camera) {
                decisions.append($0)
            }
        }

        XCTAssertEqual(decisions, [.grant, .prompt])
    }

    func testJSStringLiteralKeepsCallbackIdAsData() {
        let context = JSContext()!
        let callbackId = "'+(globalThis.pwned=1)+'\"\\\u{2028}"

        let value = context.evaluateScript(CapacitorBridge.jsStringLiteral(callbackId))

        XCTAssertEqual(value?.toString(), callbackId)
        XCTAssertTrue(context.evaluateScript("typeof globalThis.pwned")?.toString() == "undefined")
    }

    func testSubframePromptDoesNotInvokeCookiesBridge() {
        var completionCalled = false
        handler.webView(
            webView,
            runJavaScriptTextInputPanelWithPrompt: #"{"type":"CapacitorCookies.get"}"#,
            defaultText: nil,
            initiatedByFrame: StubFrameInfo.subframe
        ) { _ in
            completionCalled = true
        }

        XCTAssertFalse(completionCalled)
        XCTAssertEqual(viewController?.presentedControllers.count, 1)
    }

    func testSubframeCookiePromptCompletesOnceWithNilWhenNoPresenter() {
        // bridge.bridgeDelegate is weak, so releasing viewController leaves the bridge alive
        // with a nil viewController.
        viewController = nil
        XCTAssertNotNil(handler.bridge)
        XCTAssertNil(handler.bridge?.viewController)

        var completions: [String?] = []
        handler.webView(
            webView,
            runJavaScriptTextInputPanelWithPrompt: #"{"type":"CapacitorCookies.get"}"#,
            defaultText: nil,
            initiatedByFrame: StubFrameInfo.subframe
        ) { result in
            completions.append(result)
        }

        XCTAssertEqual(completions, [nil])
    }

    func testConfirmCompletesOnceWithFalseWhenNoPresenter() {
        viewController = nil
        XCTAssertNil(handler.bridge?.viewController)

        var completions: [Bool] = []
        handler.webView(
            webView,
            runJavaScriptConfirmPanelWithMessage: "Continue?",
            initiatedByFrame: StubFrameInfo.main
        ) { result in
            completions.append(result)
        }

        XCTAssertEqual(completions, [false])
    }

    func testMainFramePromptHandlesCapacitorCookiesGet() {
        var result: String?
        handler.webView(
            webView,
            runJavaScriptTextInputPanelWithPrompt: #"{"type":"CapacitorCookies.get"}"#,
            defaultText: nil,
            initiatedByFrame: StubFrameInfo.main
        ) { result = $0 }

        XCTAssertNotNil(result)
        XCTAssertEqual(viewController?.presentedControllers.count, 0)
    }
}

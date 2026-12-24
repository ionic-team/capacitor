import WebKit
import XCTest

@testable import Capacitor

private class CookieSchemeTask: NSObject, WKURLSchemeTask {
    let request: URLRequest
    private(set) var response: URLResponse?
    private(set) var body = Data()
    private(set) var finished = false
    private(set) var failure: Error?

    init(method: String = "GET", host: String = "localhost", origin: String? = nil, body: Data? = nil, routeHeader: Bool = true) {
        var request = URLRequest(url: URL(string: "capacitor://\(host)\(CapacitorBridge.cookiesStartIdentifier)")!)
        request.httpMethod = method
        request.httpBody = body
        if routeHeader {
            request.setValue("1", forHTTPHeaderField: WebViewAssetHandler.cookiesRequestHeader)
        }
        if let origin = origin {
            request.setValue(origin, forHTTPHeaderField: "Origin")
        }
        self.request = request
        super.init()
    }

    var text: String { String(decoding: body, as: UTF8.self) }

    func didReceive(_ response: URLResponse) { self.response = response }
    func didReceive(_ data: Data) { body.append(data) }
    func didFinish() { finished = true }
    func didFailWithError(_ error: Error) { failure = error }
}

// The patched document.cookie reaches native through this route with a synchronous XHR instead of
// prompt(), whose modal dialog pauses playing media (#8539).
class CookieRouteTests: XCTestCase {
    private let webView = WKWebView()
    private let cookieName = "capCookieRouteTest"

    override func tearDown() {
        HTTPCookieStorage.shared.cookies?.filter { $0.name == cookieName }.forEach {
            HTTPCookieStorage.shared.deleteCookie($0)
        }
        super.tearDown()
    }

    private func assetHandler(cookiesEnabled: Bool) -> WebViewAssetHandler {
        let descriptor = InstanceDescriptor()
        descriptor.pluginConfigurations = ["CapacitorCookies": ["enabled": cookiesEnabled]]
        let handler = WebViewAssetHandler(router: CapacitorRouter())
        handler.setConfiguration(InstanceConfiguration(with: descriptor, isDebug: true))
        return handler
    }

    private func setBody(_ action: String) throws -> Data {
        try JSONSerialization.data(withJSONObject: ["action": action, "domain": ""])
    }

    func testIsInternalProxyPath() {
        XCTAssertTrue(CapacitorBridge.isInternalProxyPath(CapacitorBridge.cookiesStartIdentifier))
    }

    func testNotServedWhenCookiesDisabled() {
        let task = CookieSchemeTask()
        assetHandler(cookiesEnabled: false).webView(webView, start: task)
        XCTAssertEqual((task.failure as? URLError)?.code, .unsupportedURL)
    }

    func testRejectsOtherOrigins() {
        let handler = assetHandler(cookiesEnabled: true)
        for origin in ["https://evil.example", "capacitor://evil.example", "capacitor://localhost:8080", "null", "%"] {
            let task = CookieSchemeTask(origin: origin)
            handler.webView(webView, start: task)
            XCTAssertEqual((task.failure as? URLError)?.code, .unsupportedURL, origin)
        }
    }

    func testRejectsRequestsWithoutRouteHeader() {
        let task = CookieSchemeTask(routeHeader: false)
        assetHandler(cookiesEnabled: true).webView(webView, start: task)
        XCTAssertEqual((task.failure as? URLError)?.code, .unsupportedURL)
    }

    func testRejectsOtherHosts() {
        let handler = assetHandler(cookiesEnabled: true)
        for origin in [nil, "capacitor://evil.example"] {
            let task = CookieSchemeTask(host: "evil.example", origin: origin)
            handler.webView(webView, start: task)
            XCTAssertEqual((task.failure as? URLError)?.code, .unsupportedURL, origin ?? "no origin")
        }
    }

    func testRejectsOtherMethods() {
        let handler = assetHandler(cookiesEnabled: true)
        for method in ["OPTIONS", "PUT", "DELETE"] {
            let task = CookieSchemeTask(method: method, origin: "capacitor://localhost")
            handler.webView(webView, start: task)
            XCTAssertEqual((task.failure as? URLError)?.code, .unsupportedURL, method)
        }
    }

    func testRejectsMalformedSet() {
        let task = CookieSchemeTask(method: "POST", origin: "capacitor://localhost", body: Data("{}".utf8))
        assetHandler(cookiesEnabled: true).webView(webView, start: task)
        XCTAssertEqual((task.failure as? URLError)?.code, .cannotDecodeContentData)
    }

    func testSetThenGet() throws {
        let handler = assetHandler(cookiesEnabled: true)

        let set = CookieSchemeTask(method: "POST", origin: "capacitor://localhost", body: try setBody("\(cookieName)=1; path=/"))
        handler.webView(webView, start: set)
        XCTAssertNil(set.failure)
        XCTAssertTrue(set.finished)

        let get = CookieSchemeTask()
        handler.webView(webView, start: get)
        XCTAssertNil(get.failure)
        XCTAssertTrue(get.finished)
        XCTAssertTrue(get.text.contains("\(cookieName)=1"), get.text)
    }

    func testResponseIsInertAndUncached() throws {
        let task = CookieSchemeTask()
        assetHandler(cookiesEnabled: true).webView(webView, start: task)
        let response = try XCTUnwrap(task.response as? HTTPURLResponse)
        XCTAssertEqual(response.statusCode, 200)
        XCTAssertEqual(response.value(forHTTPHeaderField: "Cache-Control"), "no-store")
        XCTAssertEqual(response.value(forHTTPHeaderField: "X-Content-Type-Options"), "nosniff")
        XCTAssertEqual(response.value(forHTTPHeaderField: "Content-Security-Policy"), "sandbox; frame-ancestors 'none'")
        XCTAssertEqual(response.value(forHTTPHeaderField: WebViewAssetHandler.cookiesRequestHeader), "1")
    }

    // The other tests build the request by hand. This one checks that WebKit delivers a synchronous XHR,
    // its custom header and its POST body to the scheme handler, as the patched document.cookie sends them.
    func testSynchronousXHRFromWebView() throws {
        let handler = assetHandler(cookiesEnabled: true)
        let configuration = WKWebViewConfiguration()
        configuration.setURLSchemeHandler(handler, forURLScheme: CapacitorBridge.defaultScheme)
        let webView = WKWebView(frame: .zero, configuration: configuration)

        let loaded = expectation(description: "page loaded")
        let navigationDelegate = LoadDelegate { loaded.fulfill() }
        webView.navigationDelegate = navigationDelegate
        webView.loadHTMLString("<html></html>", baseURL: URL(string: "capacitor://localhost/"))
        wait(for: [loaded], timeout: 10)

        let script = """
        (() => {
          const request = (method, body) => {
            const xhr = new XMLHttpRequest();
            xhr.open(method, '\(CapacitorBridge.cookiesStartIdentifier)', false);
            xhr.setRequestHeader('\(WebViewAssetHandler.cookiesRequestHeader)', '1');
            xhr.send(body);
            return xhr.status + ' ' + xhr.getResponseHeader('\(WebViewAssetHandler.cookiesRequestHeader)') + ' ' + xhr.responseText;
          };
          const set = request('POST', JSON.stringify({ action: '\(cookieName)=2; path=/', domain: '' }));
          return [set, request('GET', null)];
        })()
        """
        let evaluated = expectation(description: "script evaluated")
        var result: [String] = []
        webView.evaluateJavaScript(script) { value, error in
            XCTAssertNil(error)
            result = value as? [String] ?? []
            evaluated.fulfill()
        }
        wait(for: [evaluated], timeout: 10)

        XCTAssertEqual(result.count, 2)
        XCTAssertEqual(result.first, "200 1 ")
        XCTAssertTrue(result.last?.hasPrefix("200 1 ") == true, result.last ?? "")
        XCTAssertTrue(result.last?.contains("\(cookieName)=2") == true, result.last ?? "")
    }
}

private class LoadDelegate: NSObject, WKNavigationDelegate {
    private let onLoad: () -> Void

    init(onLoad: @escaping () -> Void) {
        self.onLoad = onLoad
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        onLoad()
    }
}

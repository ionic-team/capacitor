import Foundation
import WebKit

extension WebViewAssetHandler {
    static let cookiesRequestHeader = "X-Capacitor-Cookies"

    // The synchronous channel behind the patched document.cookie. It replaces prompt(), whose modal
    // dialog makes WebKit pause playing media (#8539). Subresource loads such as <script src> send no
    // Origin header, so the route also requires a custom header: those loads can't set one, and a
    // cross-origin request that does is preflighted with an Origin. A same-origin GET sends no Origin either,
    // so it falls back to the request URL; that always matches, and the header is what keeps others out.
    func handleCapacitorCookiesRequest(_ urlSchemeTask: WKURLSchemeTask, _ localUrl: URL, _ configuration: InstanceConfiguration?) {
        let request = urlSchemeTask.request
        guard let configuration = configuration,
              configuration.getPluginConfig("CapacitorCookies").isPatchEnabled(),
              request.httpMethod == "GET" || request.httpMethod == "POST",
              request.value(forHTTPHeaderField: Self.cookiesRequestHeader) == "1",
              isAppOrigin(request.value(forHTTPHeaderField: "Origin") ?? localUrl.absoluteString, configuration) else {
            CAPLog.print("⚡️  CapacitorCookies: rejected \(request.httpMethod ?? "?") request to \(localUrl.path)")
            urlSchemeTask.didFailWithError(URLError(.unsupportedURL))
            return
        }

        let cookieManager = CapacitorCookieManager(configuration)
        var body = ""
        if request.httpMethod == "POST" {
            guard let data = request.httpBody,
                  let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let action = payload["action"] as? String,
                  let domain = payload["domain"] as? String else {
                CAPLog.print("⚡️  CapacitorCookies: could not read the cookie to set from the request body")
                urlSchemeTask.didFailWithError(URLError(.cannotDecodeContentData))
                return
            }
            cookieManager.setCookie(domain, action)
        } else {
            body = cookieManager.getCookies()
        }

        let headers = [
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox; frame-ancestors 'none'",
            Self.cookiesRequestHeader: "1"
        ]
        guard let response = HTTPURLResponse(url: localUrl, statusCode: 200, httpVersion: nil, headerFields: headers) else {
            urlSchemeTask.didFailWithError(URLError(.unknown))
            return
        }
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(Data(body.utf8))
        urlSchemeTask.didFinish()
    }

    func isAppOrigin(_ origin: String, _ configuration: InstanceConfiguration) -> Bool {
        guard let url = URL(string: origin) else {
            return false
        }
        return !configuration.appURLs(scheme: url.scheme, host: url.host, port: url.port).isEmpty
    }
}

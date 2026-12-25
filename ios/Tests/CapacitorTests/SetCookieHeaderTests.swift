import WebKit
import XCTest

@testable import Capacitor

class SetCookieHeaderTests: XCTestCase {
    func testKeepsTheCommaOfAnExpiresDate() {
        let header = "session=abc; Expires=Wed, 16 Dec 2026 10:00:00 GMT; Path=/"
        XCTAssertEqual(HttpRequestHandler.splitSetCookieHeader(header), [header])
    }

    func testSplitsJoinedCookiesWithExpiresDates() {
        let header = "a=1; Expires=Wed, 16 Dec 2026 10:00:00 GMT; Path=/, "
            + "b=2; Path=/api; Expires=Thu, 17 Dec 2026 10:00:00 GMT, c=3"
        XCTAssertEqual(HttpRequestHandler.splitSetCookieHeader(header), [
            "a=1; Expires=Wed, 16 Dec 2026 10:00:00 GMT; Path=/",
            "b=2; Path=/api; Expires=Thu, 17 Dec 2026 10:00:00 GMT",
            "c=3"
        ])
    }

    func testSplitsCookiesWithoutAttributes() {
        XCTAssertEqual(HttpRequestHandler.splitSetCookieHeader("a=1,b=2, c=3"), ["a=1", "b=2", "c=3"])
    }

    func testKeepsAnEmptyCookieValue() {
        XCTAssertEqual(HttpRequestHandler.splitSetCookieHeader("a=; Path=/, b=2"), ["a=; Path=/", "b=2"])
    }

    func testEachPartParsesWithItsExpiresDate() throws {
        let header = "a=1; Expires=Wed, 16 Dec 2026 10:00:00 GMT; Path=/, b=2; Path=/"
        let url = try XCTUnwrap(URL(string: "https://example.com"))
        let cookies = HttpRequestHandler.splitSetCookieHeader(header).flatMap {
            HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": $0], for: url)
        }
        XCTAssertEqual(cookies.map(\.name), ["a", "b"])
        let first = try XCTUnwrap(cookies.first)
        XCTAssertEqual(first.expiresDate, Date(timeIntervalSince1970: 1_797_415_200))
        XCTAssertEqual(first.path, "/")
    }
}

class SetCookiesFromResponseTests: XCTestCase {
    private let host = "set-cookie-tests.example.com"
    private let expired = "Expires=Thu, 01 Jan 1970 00:00:00 GMT"

    override func tearDown() async throws {
        for cookie in storedCookies() {
            HTTPCookieStorage.shared.deleteCookie(cookie)
        }
        for cookie in await webViewCookies() {
            await deleteFromWebView(cookie)
        }
    }

    func testKeepsTheExpiresDateOfJoinedCookies() throws {
        try receive("sid=abc; Path=/; Expires=\(tomorrow()), theme=dark; Path=/")

        let cookies = storedCookies()
        XCTAssertEqual(Set(cookies.map(\.name)), ["sid", "theme"])
        let sid = try XCTUnwrap(cookies.first { $0.name == "sid" })
        XCTAssertGreaterThan(try XCTUnwrap(sid.expiresDate), Date())
        let theme = try XCTUnwrap(cookies.first { $0.name == "theme" })
        XCTAssertNil(theme.expiresDate)
    }

    func testAnExpiredCookieIsRemovedFromBothStores() async throws {
        try await assertDeletes("sid=; Path=/; \(expired)")
    }

    func testMaxAgeZeroIsRemovedFromBothStores() async throws {
        try await assertDeletes("sid=; Path=/; Max-Age=0")
    }

    private func assertDeletes(_ deletion: String, line: UInt = #line) async throws {
        try receive("sid=abc; Path=/; Expires=\(tomorrow()), theme=dark; Path=/")
        try await assertWebViewCookies(["sid", "theme"], line: line)

        try receive("\(deletion), lang=en; Path=/")
        XCTAssertEqual(Set(storedCookies().map(\.name)), ["theme", "lang"], line: line)
        try await assertWebViewCookies(["theme", "lang"], line: line)
    }

    /// The web view's store applies changes asynchronously, so give it time to reach the expected state.
    private func assertWebViewCookies(_ expected: Set<String>, line: UInt) async throws {
        var names = Set(await webViewCookies().map(\.name))
        let deadline = Date(timeIntervalSinceNow: 5)
        while names != expected, Date() < deadline {
            try await Task.sleep(nanoseconds: 50_000_000)
            names = Set(await webViewCookies().map(\.name))
        }
        XCTAssertEqual(names, expected, line: line)
    }

    private func receive(_ setCookie: String) throws {
        let descriptor = InstanceDescriptor()
        descriptor.serverURL = "https://\(host)"
        let config = InstanceConfiguration(with: descriptor, isDebug: true)
        let response = try XCTUnwrap(HTTPURLResponse(
            url: config.serverURL,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: ["Set-Cookie": setCookie]
        ))
        HttpRequestHandler.setCookiesFromResponse(response, config)
    }

    private func tomorrow() -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "EEE, dd MMM yyyy HH:mm:ss 'GMT'"
        return formatter.string(from: Date(timeIntervalSinceNow: 24 * 60 * 60))
    }

    private func storedCookies() -> [HTTPCookie] {
        (HTTPCookieStorage.shared.cookies ?? []).filter { $0.domain == host }
    }

    @MainActor
    private func webViewCookies() async -> [HTTPCookie] {
        await withCheckedContinuation { continuation in
            WKWebsiteDataStore.default().httpCookieStore.getAllCookies { cookies in
                continuation.resume(returning: cookies.filter { $0.domain == self.host })
            }
        }
    }

    @MainActor
    private func deleteFromWebView(_ cookie: HTTPCookie) async {
        await WKWebsiteDataStore.default().httpCookieStore.deleteCookie(cookie)
    }
}

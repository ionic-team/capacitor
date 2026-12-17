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
        XCTAssertEqual(cookies[0].expiresDate, Date(timeIntervalSince1970: 1_797_415_200))
        XCTAssertEqual(cookies[0].path, "/")
    }
}

import WebKit
import XCTest

@testable import Capacitor

private class StubSchemeTask: NSObject, WKURLSchemeTask {
    let request: URLRequest
    private(set) var response: URLResponse?
    private(set) var data = Data()
    private(set) var finished = false
    private(set) var failure: Error?

    init(url: String, range: String? = nil) {
        var request = URLRequest(url: URL(string: url)!)
        request.setValue(range, forHTTPHeaderField: "Range")
        self.request = request
        super.init()
    }

    func didReceive(_ response: URLResponse) { self.response = response }
    func didReceive(_ data: Data) { self.data.append(data) }
    func didFinish() { finished = true }
    func didFailWithError(_ error: Error) { failure = error }
}

// WebKit reports a response that is not an HTTPURLResponse as status 0, so `fetch()` of a
// media file must get an HTTP response like any other file, or `response.ok` is false.
class WebViewAssetHandlerMediaTests: XCTestCase {
    private let webView = WKWebView()
    private let bytes = Data((0..<64).map { UInt8($0) })
    private var dir: URL!

    override func setUpWithError() throws {
        try super.setUpWithError()
        dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: dir)
        try super.tearDownWithError()
    }

    func testAppMediaAssetWithoutRangeGetsHTTP200() throws {
        try bytes.write(to: dir.appendingPathComponent("test.mp3"))
        let handler = WebViewAssetHandler(router: CapacitorRouter())
        handler.setAssetPath(dir.path)

        let task = StubSchemeTask(url: "capacitor://localhost/test.mp3")
        handler.webView(webView, start: task)

        XCTAssertNil(task.failure)
        let response = try XCTUnwrap(task.response as? HTTPURLResponse)
        XCTAssertEqual(response.statusCode, 200)
        XCTAssertEqual(response.expectedContentLength, Int64(bytes.count))
        XCTAssertEqual(response.value(forHTTPHeaderField: "Content-Type"), "audio/mpeg")
        XCTAssertEqual(task.data, bytes)
        XCTAssertTrue(task.finished)
    }

    func testFileRouteMediaWithoutRangeGetsSandboxedHTTP200() throws {
        let file = dir.appendingPathComponent("recording.m4a")
        try bytes.write(to: file)

        let task = StubSchemeTask(url: "capacitor://localhost\(CapacitorBridge.fileStartIdentifier)\(file.path)")
        WebViewAssetHandler(router: CapacitorRouter()).webView(webView, start: task)

        XCTAssertNil(task.failure)
        let response = try XCTUnwrap(task.response as? HTTPURLResponse)
        XCTAssertEqual(response.statusCode, 200)
        XCTAssertEqual(response.expectedContentLength, Int64(bytes.count))
        XCTAssertEqual(response.value(forHTTPHeaderField: "Content-Security-Policy"), "sandbox; frame-ancestors 'none'")
        XCTAssertEqual(task.data, bytes)
        XCTAssertTrue(task.finished)
    }

    func testMediaRangeRequestStillGetsHTTP206() throws {
        try bytes.write(to: dir.appendingPathComponent("test.mp4"))
        let handler = WebViewAssetHandler(router: CapacitorRouter())
        handler.setAssetPath(dir.path)

        let task = StubSchemeTask(url: "capacitor://localhost/test.mp4", range: "bytes=0-1")
        handler.webView(webView, start: task)

        XCTAssertNil(task.failure)
        let response = try XCTUnwrap(task.response as? HTTPURLResponse)
        XCTAssertEqual(response.statusCode, 206)
        XCTAssertEqual(response.value(forHTTPHeaderField: "Content-Range"), "bytes 0-1/64")
        XCTAssertEqual(task.data, bytes.prefix(2))
        XCTAssertTrue(task.finished)
    }
}

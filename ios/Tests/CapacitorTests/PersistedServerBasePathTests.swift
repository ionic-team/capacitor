import WebKit
import XCTest

@testable import Capacitor

private class RecordingWebView: WKWebView {
    private(set) var loadedPaths: [String] = []

    override func load(_ request: URLRequest) -> WKNavigation? {
        loadedPaths.append(request.url?.path ?? "")
        return nil
    }
}

private class StartPathBridgeViewController: CAPBridgeViewController {
    var appLocation: URL!

    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = InstanceDescriptor(at: appLocation, configuration: nil)
        descriptor.appStartPath = "/boot/index.html"
        return descriptor
    }

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        RecordingWebView(frame: frame, configuration: configuration)
    }
}

// Live update plugins persist the server base path to start the app from a downloaded web app.
class PersistedServerBasePathTests: XCTestCase {
    private let key = "serverBasePath"
    private var builtIn: URL!
    private var snapshot: URL!

    override func setUpWithError() throws {
        let name = UUID().uuidString
        let library = try XCTUnwrap(FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask).first)
        builtIn = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        snapshot = library.appendingPathComponent("NoCloud/ionic_built_snapshots").appendingPathComponent(name)
        for location in [builtIn!, snapshot!] {
            let boot = location.appendingPathComponent("boot")
            try FileManager.default.createDirectory(at: boot, withIntermediateDirectories: true)
            try "app".write(to: boot.appendingPathComponent("index.html"), atomically: true, encoding: .utf8)
        }
    }

    override func tearDownWithError() throws {
        KeyValueStore.standard[key] = nil as String?
        try? FileManager.default.removeItem(at: builtIn)
        try? FileManager.default.removeItem(at: snapshot)
    }

    private func launch() throws -> (bridge: CAPBridgeViewController, loadedPaths: [String]) {
        let viewController = StartPathBridgeViewController()
        viewController.appLocation = builtIn
        viewController.isNewBinary = false
        viewController.loadViewIfNeeded()

        // Let a load that was queued on the main queue run
        let mainQueueDrained = expectation(description: "main queue drained")
        DispatchQueue.main.async { mainQueueDrained.fulfill() }
        wait(for: [mainQueueDrained], timeout: 5)

        let webView = try XCTUnwrap(viewController.webView as? RecordingWebView)
        return (viewController, webView.loadedPaths)
    }

    func testStartsOnAppStartPathFromPersistedServerBasePath() throws {
        KeyValueStore.standard[key] = snapshot.path

        let (bridge, loadedPaths) = try launch()

        XCTAssertEqual(bridge.getServerBasePath(), snapshot.path)
        XCTAssertEqual(loadedPaths, ["/boot/index.html"])
    }

    func testStartsOnAppStartPathWhenPersistedServerBasePathIsMissing() throws {
        KeyValueStore.standard[key] = snapshot.path
        try FileManager.default.removeItem(at: snapshot)

        let (bridge, loadedPaths) = try launch()

        XCTAssertEqual(bridge.getServerBasePath(), builtIn.path)
        XCTAssertEqual(loadedPaths, ["/boot/index.html"])
    }
}

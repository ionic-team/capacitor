import UserNotifications
import XCTest
@testable import Capacitor

private class EmptyCoder: NSCoder {
    override var allowsKeyedCoding: Bool { true }
    override func decodeObject(forKey key: String) -> Any? { nil }
    override func decodeInt64(forKey key: String) -> Int64 { 0 }
    override func containsValue(forKey key: String) -> Bool { false }
}

private class RecordingHandler: NSObject, NotificationHandlerProtocol {
    var received: [UNNotificationResponse] = []

    func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions { [] }

    func didReceive(response: UNNotificationResponse) {
        received.append(response)
    }
}

class NotificationRouterTests: XCTestCase {
    private var holder = LaunchResponseHolder()

    override func setUp() {
        super.setUp()
        drainMainQueue()
        NotificationRouter.launchResponseHolder.discard()
    }

    override func tearDown() {
        NotificationRouter.launchResponseHolder.discard()
        super.tearDown()
    }

    private func makeResponse() throws -> UNNotificationResponse {
        try XCTUnwrap(UNNotificationResponse(coder: EmptyCoder()))
    }

    func testTakeReturnsNilWhenNothingIsHeld() {
        XCTAssertNil(holder.take())
    }

    func testTakeReturnsHeldResponseOnce() throws {
        let response = try makeResponse()
        var completed = 0
        holder.hold(response) { completed += 1 }

        let taken = holder.take()

        XCTAssertTrue(taken?.0 === response)
        XCTAssertNil(holder.take())
        XCTAssertEqual(completed, 0)
        taken?.1()
        XCTAssertEqual(completed, 1)
    }

    func testHoldingAnotherResponseCompletesThePreviousOne() throws {
        var firstCompleted = 0
        var secondCompleted = 0
        holder.hold(try makeResponse()) { firstCompleted += 1 }
        let second = try makeResponse()

        holder.hold(second) { secondCompleted += 1 }

        XCTAssertEqual(firstCompleted, 1)
        XCTAssertEqual(secondCompleted, 0)
        XCTAssertTrue(holder.take()?.0 === second)
    }

    func testDiscardCompletesAndClearsHeldResponse() throws {
        var completed = 0
        holder.hold(try makeResponse()) { completed += 1 }

        holder.discard()
        holder.discard()

        XCTAssertEqual(completed, 1)
        XCTAssertNil(holder.take())
    }

    func testDeliverLaunchResponseRoutesHeldResponseToHandler() throws {
        let router = NotificationRouter()
        let handler = RecordingHandler()
        router.localNotificationHandler = handler
        let response = try makeResponse()
        var completed = 0
        NotificationRouter.launchResponseHolder.hold(response) { completed += 1 }

        router.deliverLaunchResponse()

        XCTAssertEqual(handler.received.count, 1)
        XCTAssertTrue(handler.received.first === response)
        XCTAssertEqual(completed, 1)
        XCTAssertNil(NotificationRouter.launchResponseHolder.take())
    }

    func testDeliverLaunchResponseWithNothingHeldDoesNothing() {
        let router = NotificationRouter()
        let handler = RecordingHandler()
        router.localNotificationHandler = handler

        router.deliverLaunchResponse()

        XCTAssertTrue(handler.received.isEmpty)
    }

    func testDisablingNotificationHandlingDiscardsHeldResponse() throws {
        let router = NotificationRouter()
        var completed = 0
        NotificationRouter.launchResponseHolder.hold(try makeResponse()) { completed += 1 }

        router.handleApplicationNotifications = false

        XCTAssertEqual(completed, 1)
        XCTAssertNil(NotificationRouter.launchResponseHolder.take())
    }

    private func makeBridge(handleApplicationNotifications: Bool) -> MockBridge {
        let descriptor = InstanceDescriptor()
        descriptor.handleApplicationNotifications = handleApplicationNotifications
        return MockBridge(
            with: InstanceConfiguration(with: descriptor, isDebug: true),
            delegate: MockBridgeViewController(),
            assetHandler: MockAssetHandler(router: CapacitorRouter()),
            delegationHandler: MockDelegationHandler()
        )
    }

    private func drainMainQueue() {
        let drained = expectation(description: "main queue drained")
        DispatchQueue.main.async { drained.fulfill() }
        wait(for: [drained], timeout: 1)
    }

    func testBridgeCreatedOutsideViewControllerDeliversHeldResponse() throws {
        let response = try makeResponse()
        var completed = 0
        NotificationRouter.launchResponseHolder.hold(response) { completed += 1 }
        let bridge = makeBridge(handleApplicationNotifications: true)
        let handler = RecordingHandler()
        bridge.notificationRouter.localNotificationHandler = handler

        drainMainQueue()

        XCTAssertEqual(handler.received.count, 1)
        XCTAssertTrue(handler.received.first === response)
        XCTAssertEqual(completed, 1)
        XCTAssertNil(NotificationRouter.launchResponseHolder.take())
    }

    func testBridgeWithNotificationHandlingDisabledDiscardsHeldResponse() throws {
        var completed = 0
        NotificationRouter.launchResponseHolder.hold(try makeResponse()) { completed += 1 }
        let bridge = makeBridge(handleApplicationNotifications: false)
        let handler = RecordingHandler()
        bridge.notificationRouter.localNotificationHandler = handler

        drainMainQueue()

        XCTAssertTrue(handler.received.isEmpty)
        XCTAssertEqual(completed, 1)
    }
}

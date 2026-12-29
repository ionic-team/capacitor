import Foundation

@objc(CAPNotificationRouter) public class NotificationRouter: NSObject, UNUserNotificationCenterDelegate {
    // UNUserNotificationCenter.current() raises when the process has no application bundle, which
    // is the case in a host-less unit test runner and some extension contexts. There is no
    // notification center to register with there, so treat it as unavailable rather than trapping.
    private static var isNotificationCenterAvailable: Bool {
        return ["app", "appex"].contains(Bundle.main.bundleURL.pathExtension)
    }

    var handleApplicationNotifications: Bool {
        get {
            guard Self.isNotificationCenterAvailable else { return false }
            return UNUserNotificationCenter.current().delegate === self
        }
        set {
            if !newValue {
                Self.launchResponseHolder.discard()
            }
            guard Self.isNotificationCenterAvailable else { return }
            let center = UNUserNotificationCenter.current()

            if newValue {
                center.delegate = self
            } else if center.delegate === self || center.delegate === Self.launchResponseHolder {
                center.delegate = nil
            }
        }
    }

    /// Stands in as the notification center's delegate from launch until a bridge's router takes over.
    static let launchResponseHolder = LaunchResponseHolder()

    /// Makes `launchResponseHolder` the notification center's delegate, unless the app already set one.
    ///
    /// UIKit delivers the response to the notification tap that launches the app while the scene connects, and drops
    /// it if the notification center has no delegate. With the SwiftUI template the bridge, and so its router, only
    /// exists once SwiftUI renders `CapacitorView`, which is too late. Called on
    /// `UIApplication.didFinishLaunchingNotification`, before any scene connects.
    @objc public static func holdLaunchResponse() {
        guard isNotificationCenterAvailable else { return }
        let center = UNUserNotificationCenter.current()
        if center.delegate == nil {
            center.delegate = launchResponseHolder
        }
    }

    /// Hands the response held since launch, if any, to this router's handlers.
    ///
    /// Call once the bridge's plugins are loaded, so that the handlers they register receive it.
    func deliverLaunchResponse() {
        guard let (response, completionHandler) = Self.launchResponseHolder.take() else { return }
        route(response, completionHandler: completionHandler)
    }

    public weak var pushNotificationHandler: NotificationHandlerProtocol? {
        didSet {
            if pushNotificationHandler != nil, oldValue != nil {
                CAPLog.print("Push notification handler overriding previous instance: \(String(describing: type(of: oldValue)))")
            }
        }
    }

    public weak var localNotificationHandler: NotificationHandlerProtocol? {
        didSet {
            if localNotificationHandler != nil, oldValue != nil {
                CAPLog.print("Local notification handler overriding previous instance: \(String(describing: type(of: oldValue)))")
            }
        }
    }

    public func userNotificationCenter(_ center: UNUserNotificationCenter,
                                       willPresent notification: UNNotification,
                                       withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        let presentationOptions: UNNotificationPresentationOptions?

        if notification.request.trigger?.isKind(of: UNPushNotificationTrigger.self) == true {
            presentationOptions = pushNotificationHandler?.willPresent(notification: notification)
        } else {
            presentationOptions = localNotificationHandler?.willPresent(notification: notification)
        }

        completionHandler(presentationOptions ?? [])
    }

    public func userNotificationCenter(_ center: UNUserNotificationCenter,
                                       didReceive response: UNNotificationResponse,
                                       withCompletionHandler completionHandler: @escaping () -> Void) {
        route(response, completionHandler: completionHandler)
    }

    private func route(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) {
        if response.notification.request.trigger?.isKind(of: UNPushNotificationTrigger.self) == true {
            pushNotificationHandler?.didReceive(response: response)
        } else {
            localNotificationHandler?.didReceive(response: response)
        }

        completionHandler()
    }
}

/// Keeps the response to the notification tap that launched the app until a bridge's router can take it.
final class LaunchResponseHolder: NSObject, UNUserNotificationCenterDelegate {
    private var pending: (response: UNNotificationResponse, completionHandler: () -> Void)?

    func take() -> (UNNotificationResponse, () -> Void)? {
        defer { pending = nil }
        return pending
    }

    func discard() {
        take()?.1()
    }

    func hold(_ response: UNNotificationResponse, completionHandler: @escaping () -> Void) {
        discard()
        pending = (response, completionHandler)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        hold(response, completionHandler: completionHandler)
    }
}

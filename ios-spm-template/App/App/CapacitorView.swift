import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CapacitorHostViewController {
        CapacitorHostViewController()
    }

    public func updateUIViewController(_ vc: CapacitorHostViewController, context: Context) {}
}

/// Hosts `CAPBridgeViewController` as a child so that SwiftUI sizes this view, not the
/// web view. Plugins such as `@capacitor/keyboard` (`resize: "native"`) set the web
/// view's frame themselves, and SwiftUI would otherwise reset it on its next layout pass.
public final class CapacitorHostViewController: UIViewController {
    public let bridgeViewController = CAPBridgeViewController()

    override public func viewDidLoad() {
        super.viewDidLoad()
        addChild(bridgeViewController)
        bridgeViewController.view.frame = view.bounds
        bridgeViewController.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(bridgeViewController.view)
        bridgeViewController.didMove(toParent: self)
    }

    override public var childForStatusBarStyle: UIViewController? { bridgeViewController }
    override public var childForStatusBarHidden: UIViewController? { bridgeViewController }
    override public var childForHomeIndicatorAutoHidden: UIViewController? { bridgeViewController }
    override public var childForScreenEdgesDeferringSystemGestures: UIViewController? { bridgeViewController }
}

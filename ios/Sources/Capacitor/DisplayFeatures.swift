import WebKit

internal class DisplayFeatures {
    private weak var webView: WKWebView?
    private var observation: NSKeyValueObservation?
    private var tracker: UIView?
    private var division: CGRect?
    private var lastState: DisplayFeaturesState?

    init(webView: WKWebView) {
        self.webView = webView
        observation = webView.layer.observe(\.bounds) { [weak self] _, _ in
            DispatchQueue.main.async {
                self?.refresh()
            }
        }
        trackDivision(in: webView)
    }

    deinit {
        observation?.invalidate()
        tracker?.removeFromSuperview()
    }

    private func trackDivision(in webView: WKWebView) {
        #if canImport(UIKit, _version: 9127.1)
        if #available(iOS 27.1, *) {
            let tracker = ReservedRegionTracker(frame: webView.bounds)
            tracker.onChange = { [weak self] division in
                DispatchQueue.main.async {
                    self?.division = division
                    self?.refresh()
                }
            }
            webView.addSubview(tracker)
            self.tracker = tracker
        }
        #endif
    }

    private func refresh() {
        guard let webView else {
            return
        }
        let state = DisplayFeaturesState.compute(bounds: webView.bounds.size, division: division)
        guard state != lastState else {
            return
        }
        lastState = state
        webView.evaluateJavaScript(state.updateScript)
    }
}

#if canImport(UIKit, _version: 9127.1)
// UIKit has no change notification for reserved regions;
// it re-runs updateConstraints() when a region read there changes.
@available(iOS 27.1, *)
private final class ReservedRegionTracker: UIView {
    var onChange: ((CGRect?) -> Void)?
    private var division: CGRect?

    override static var requiresConstraintBasedLayout: Bool {
        true
    }

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        backgroundColor = .clear
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
    }

    required init?(coder: NSCoder) {
        nil
    }

    override func updateConstraints() {
        let next = reservedRegions(kind: .division).first?.frame
        if next != division {
            division = next
            onChange?(next)
        }
        super.updateConstraints()
    }
}
#endif

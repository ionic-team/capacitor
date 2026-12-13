import WebKit

internal class DisplayFeatures {
    private weak var webView: WKWebView?
    private weak var userContentController: WKUserContentController?
    private let polyfill: String
    private var script: WKUserScript?
    private var observation: NSKeyValueObservation?
    private(set) var tracker: UIView?
    private var division: CGRect?
    private var state: DisplayFeaturesState

    init(webView: WKWebView, userContentController: WKUserContentController, polyfill: String) {
        self.webView = webView
        self.userContentController = userContentController
        self.polyfill = polyfill
        state = DisplayFeaturesState.compute(bounds: webView.bounds.size, division: nil)
        installScript()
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
        #if canImport(UIKit, _version: 9127.0.85)
        if #available(iOS 27.1, *) {
            let tracker = ReservedRegionTracker(frame: webView.bounds)
            tracker.onChange = { [weak self] division in
                DispatchQueue.main.async {
                    self?.update(division: division)
                }
            }
            webView.addSubview(tracker)
            self.tracker = tracker
        }
        #endif
    }

    func update(division: CGRect?) {
        self.division = division
        refresh()
    }

    private func refresh() {
        guard let webView else {
            return
        }
        let next = DisplayFeaturesState.compute(bounds: webView.bounds.size, division: division)
        guard !next.hasSameLayout(as: state) else {
            return
        }
        state = next
        installScript()
        webView.evaluateJavaScript(state.updateScript)
    }

    // WKWebView has no synchronous bridge, so getState() is baked into the document-start script, which is
    // swapped when it changes. WKUserContentController cannot remove a single script,
    // so the rest are re-added in order.
    private func installScript() {
        guard let userContentController else {
            return
        }
        let source = state.documentStartScript(polyfill: polyfill)
        guard source != script?.source else {
            return
        }
        let next = WKUserScript(source: source,
                                injectionTime: .atDocumentStart,
                                forMainFrameOnly: false)
        if let script {
            // userScripts is bridged lazily from a live array that removeAllUserScripts() empties, so copy it first.
            let scripts = userContentController.userScripts.map { $0 }
            userContentController.removeAllUserScripts()
            for existing in scripts {
                userContentController.addUserScript(existing === script ? next : existing)
            }
        } else {
            userContentController.addUserScript(next)
        }
        script = next
    }
}

#if canImport(UIKit, _version: 9127.0.85)
// UIKit has no change notification for reserved regions;
// it re-runs updateConstraints() and layoutSubviews() when a region read there changes.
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
        readDivision()
        super.updateConstraints()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        readDivision()
    }

    private func readDivision() {
        let next = reservedRegions(kind: .division).first.map { $0.frame.inset(by: $0.margins) }
        if next != division {
            division = next
            onChange?(next)
        }
    }
}
#endif

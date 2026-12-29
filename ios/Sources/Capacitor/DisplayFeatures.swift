import WebKit

internal class DisplayFeatures {
    private weak var webView: WKWebView?
    private weak var userContentController: WKUserContentController?
    private let polyfill: String
    private var script: WKUserScript?
    private var observation: NSKeyValueObservation?
    private(set) var tracker: UIView?
    private var division: CGRect?
    private var foldable = false
    private var state: DisplayFeaturesState

    init(webView: WKWebView, userContentController: WKUserContentController, polyfill: String) {
        self.webView = webView
        self.userContentController = userContentController
        self.polyfill = polyfill
        // Read before the first layout so the document-start seed already knows the device is foldable.
        foldable = Self.hasDivisionRegion(in: webView)
        state = DisplayFeaturesState.compute(bounds: webView.bounds.size, division: nil, foldable: foldable)
        installScript()
        observation = webView.layer.observe(\.bounds) { [weak self] _, _ in
            DispatchQueue.main.async {
                self?.refresh()
            }
        }
        trackDivision(in: webView)
        observeHinge(in: webView)
    }

    deinit {
        observation?.invalidate()
        tracker?.removeFromSuperview()
    }

    private func trackDivision(in webView: WKWebView) {
        #if canImport(UIKit, _version: 9127.0.85)
        if #available(iOS 27.1, *) {
            let tracker = ReservedRegionTracker(frame: webView.bounds)
            tracker.onChange = { [weak self] division, foldable in
                DispatchQueue.main.async {
                    self?.update(division: division, foldable: foldable)
                }
            }
            webView.addSubview(tracker)
            self.tracker = tracker
        }
        #endif
    }

    func update(division: CGRect?, foldable: Bool) {
        self.division = division
        // Sticky: a foldable stays foldable when unfolded or when its division is moved out of view.
        self.foldable = self.foldable || foldable
        refresh()
    }

    // A closed foldable may report no division at all, but its hinge is still there. The interaction is retained by
    // the web view and its handler is called with the current hinge state as soon as it is added.
    private func observeHinge(in webView: WKWebView) {
        #if canImport(UIKit, _version: 9127.0.85)
        if #available(iOS 27.1, *) {
            webView.addInteraction(UIHingeInteraction { [weak self] _, update in
                self?.handleHinge(update.hinge)
            })
        }
        #endif
    }

    #if canImport(UIKit, _version: 9127.0.85)
    @available(iOS 27.1, *)
    private func handleHinge(_ hinge: UIHinge?) {
        guard Self.hingeReportsFold(hinge?.status), !foldable else {
            return
        }
        foldable = true
        refresh()
    }

    // UIHinge has no public initializer, so this decision is kept apart from the handler to be testable.
    @available(iOS 27.1, *)
    static func hingeReportsFold(_ status: UIHinge.Status?) -> Bool {
        guard let status else {
            return false
        }
        return status != .unknown
    }
    #endif

    // An inactive division still means the device folds, so this includes inactive regions.
    private static func hasDivisionRegion(in webView: WKWebView) -> Bool {
        #if canImport(UIKit, _version: 9127.0.85)
        if #available(iOS 27.1, *) {
            return !webView.reservedRegions(kind: .division, options: .includeInactive).isEmpty
        }
        #endif
        return false
    }

    private func refresh() {
        guard let webView else {
            return
        }
        let next = DisplayFeaturesState.compute(bounds: webView.bounds.size, division: division, foldable: foldable)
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
    var onChange: ((CGRect?, Bool) -> Void)?
    private var division: CGRect?
    private var foldable = false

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
        // Posture only follows the active division; an inactive one still tells us the device is foldable.
        let regions = reservedRegions(kind: .division, options: .includeInactive)
        let next = regions.first(where: \.isActive).map { $0.frame.inset(by: $0.margins) }
        let isFoldable = !regions.isEmpty
        if next != division || isFoldable != foldable {
            division = next
            foldable = isFoldable
            onChange?(next, isFoldable)
        }
    }
}
#endif

import CoreGraphics
import Testing
import WebKit
@testable import Capacitor

struct DisplayFeaturesStateTests {
    private let bounds = CGSize(width: 800, height: 1000)

    @Test func noDivisionIsOneContinuousSegment() {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: nil)
        #expect(state.posture == "continuous")
        #expect(state.segments == [CGRect(x: 0, y: 0, width: 800, height: 1000)])
    }

    @Test func verticalDivisionSplitsSideBySide() {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: CGRect(x: 390, y: 0, width: 20, height: 1000))
        #expect(state.posture == "folded")
        #expect(state.segments == [
            CGRect(x: 0, y: 0, width: 390, height: 1000),
            CGRect(x: 410, y: 0, width: 390, height: 1000)
        ])
    }

    @Test func zeroWidthDivisionSplitsSideBySide() {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: CGRect(x: 400, y: 0, width: 0, height: 1000))
        #expect(state.posture == "folded")
        #expect(state.segments == [
            CGRect(x: 0, y: 0, width: 400, height: 1000),
            CGRect(x: 400, y: 0, width: 400, height: 1000)
        ])
    }

    @Test func horizontalDivisionSplitsStacked() {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: CGRect(x: 0, y: 490, width: 800, height: 20))
        #expect(state.posture == "folded")
        #expect(state.segments == [
            CGRect(x: 0, y: 0, width: 800, height: 490),
            CGRect(x: 0, y: 510, width: 800, height: 490)
        ])
    }

    @Test(arguments: [
        CGRect(x: -10, y: 0, width: 20, height: 1000),
        CGRect(x: 790, y: 0, width: 20, height: 1000),
        CGRect(x: 0, y: 990, width: 800, height: 20)
    ])
    func divisionNotCrossingTheWebViewIsContinuous(division: CGRect) {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: division)
        #expect(state.posture == "continuous")
        #expect(state.segments == [CGRect(x: 0, y: 0, width: 800, height: 1000)])
    }

    @Test func singleSegmentSizeIsNotPartOfTheLayout() {
        let before = DisplayFeaturesState.compute(bounds: bounds, division: nil)
        let after = DisplayFeaturesState.compute(bounds: CGSize(width: 800, height: 600), division: nil)
        #expect(before.hasSameLayout(as: after))
    }

    @Test func foldableIsPartOfTheLayout() {
        let standard = DisplayFeaturesState.compute(bounds: bounds, division: nil)
        let foldable = DisplayFeaturesState.compute(bounds: bounds, division: nil, foldable: true)
        #expect(!standard.hasSameLayout(as: foldable))
        #expect(foldable.json == #"{"foldable":true,"posture":"continuous","segments":[{"height":1000,"left":0,"top":0,"width":800}]}"#)
    }

    @Test func splitIsPartOfTheLayout() {
        let split = DisplayFeaturesState.compute(bounds: bounds, division: CGRect(x: 390, y: 0, width: 20, height: 1000))
        let moved = DisplayFeaturesState.compute(bounds: bounds, division: CGRect(x: 290, y: 0, width: 20, height: 1000))
        let whole = DisplayFeaturesState.compute(bounds: bounds, division: nil)
        #expect(split.hasSameLayout(as: split))
        #expect(!split.hasSameLayout(as: moved))
        #expect(!split.hasSameLayout(as: whole))
    }

    @Test func jsonListsEverySegment() {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: CGRect(x: 390.5, y: 0, width: 19, height: 1000))
        #expect(state.json == #"{"foldable":false,"posture":"folded","segments":[{"height":1000,"left":0,"top":0,"width":390.5},"#
            + #"{"height":1000,"left":409.5,"top":0,"width":390.5}]}"#)
        #expect(state.updateScript == "window.__osDisplayFeatures && window.__osDisplayFeatures.update(\(state.json))")
    }

    @Test func documentStartScriptSeedsGetStateBeforeThePolyfill() {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: CGRect(x: 390, y: 0, width: 20, height: 1000))
        let script = state.documentStartScript(polyfill: "polyfill();")
        #expect(script == "window.__osDisplayFeaturesNative = { getState: function () { return JSON.stringify(\(state.json)); } };"
            + "\npolyfill();")
    }

    @Test func documentStartScriptLeavesOutASingleSegment() {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: nil)
        let script = state.documentStartScript(polyfill: "polyfill();")
        #expect(script == #"window.__osDisplayFeaturesNative = { getState: function () { return JSON.stringify({"foldable":false,"posture":"continuous"}); } };"#
            + "\npolyfill();")
    }
}

@MainActor
struct DisplayFeaturesTests {
    private let contentController = WKUserContentController()
    private let webView: WKWebView

    init() {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = contentController
        webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 400, height: 800), configuration: configuration)
    }

    @Test func readsThePolyfillFromTheBundle() {
        #expect(JSExport.displayFeaturesJS()?.contains("__osDisplayFeatures") == true)
    }

    @Test func installsSeededPolyfillInEveryFrameAtDocumentStart() throws {
        let features = DisplayFeatures(webView: webView, userContentController: contentController, polyfill: "polyfill();")
        let script = try #require(contentController.userScripts.first)
        #expect(contentController.userScripts.count == 1)
        #expect(script.injectionTime == .atDocumentStart)
        #expect(!script.isForMainFrameOnly)
        #expect(script.source.contains(#"{"foldable":false,"posture":"continuous"}"#))
        #expect(script.source.hasSuffix("polyfill();"))
        withExtendedLifetime(features) {}
    }

    @Test func installsDivisionTrackerWhereReservedRegionsExist() {
        let features = DisplayFeatures(webView: webView, userContentController: contentController, polyfill: "polyfill();")
        #if canImport(UIKit, _version: 9127.0.85)
        if #available(iOS 27.1, *) {
            #expect(features.tracker?.superview === webView)
            return
        }
        #endif
        #expect(features.tracker == nil)
    }

    @Test func resizeKeepsTheInstalledScripts() async throws {
        let features = DisplayFeatures(webView: webView, userContentController: contentController, polyfill: "polyfill();")
        let installed = contentController.userScripts.map { $0 }

        webView.frame = CGRect(x: 0, y: 0, width: 600, height: 800)
        await withCheckedContinuation { continuation in
            DispatchQueue.main.async { continuation.resume() }
        }

        let scripts = contentController.userScripts
        #expect(scripts.count == installed.count)
        #expect(zip(scripts, installed).allSatisfy { $0 === $1 })
        withExtendedLifetime(features) {}
    }

    @Test func divisionChangeSwapsTheScriptInPlace() throws {
        let before = WKUserScript(source: "before();", injectionTime: .atDocumentStart, forMainFrameOnly: true)
        let after = WKUserScript(source: "after();", injectionTime: .atDocumentEnd, forMainFrameOnly: true)
        contentController.addUserScript(before)
        let features = DisplayFeatures(webView: webView, userContentController: contentController, polyfill: "polyfill();")
        contentController.addUserScript(after)

        features.update(division: CGRect(x: 190, y: 0, width: 20, height: 800), foldable: true)

        let scripts = contentController.userScripts
        #expect(scripts.count == 3)
        #expect(scripts.first === before)
        #expect(scripts.last === after)
        let seeded = try #require(scripts.dropFirst().first)
        #expect(seeded.source.contains(#""posture":"folded""#))
        #expect(seeded.source.contains(#""width":190"#))
        #expect(!seeded.isForMainFrameOnly)
    }
}

#if canImport(UIKit, _version: 9127.0.85)
struct DisplayFeaturesHingeTests {
    @Test func missingHingeSaysNothing() {
        guard #available(iOS 27.1, *) else { return }
        #expect(!DisplayFeatures.hingeReportsFold(nil))
    }

    @Test func unknownHingeSaysNothing() {
        guard #available(iOS 27.1, *) else { return }
        #expect(!DisplayFeatures.hingeReportsFold(.unknown))
    }

    @Test func aKnownHingeStatusReportsAFold() {
        guard #available(iOS 27.1, *) else { return }
        for status in [UIHinge.Status.closed, .partiallyOpen, .fullyOpen] {
            #expect(DisplayFeatures.hingeReportsFold(status))
        }
    }
}
#endif

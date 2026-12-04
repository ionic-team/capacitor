import CoreGraphics
import Testing
import WebKit
@testable import Capacitor

struct DisplayFeaturesTests {
    private let bounds = CGSize(width: 800, height: 1000)

    @Test @MainActor func exportsPolyfillAtDocumentStart() {
        let contentController = WKUserContentController()
        Capacitor.JSExport.exportDisplayFeaturesJS(userContentController: contentController)
        let script = contentController.userScripts.first
        #expect(contentController.userScripts.count == 1)
        #expect(script?.injectionTime == .atDocumentStart)
        #expect(script?.source.contains("__osDisplayFeatures") == true)
    }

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
    func divisionAtAnEdgeIsFoldedWithOneSegment(division: CGRect) {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: division)
        #expect(state.posture == "folded")
        #expect(state.segments == [CGRect(x: 0, y: 0, width: 800, height: 1000)])
    }

    @Test func updateScriptSerializesEverySegment() {
        let state = DisplayFeaturesState.compute(bounds: bounds, division: CGRect(x: 390.5, y: 0, width: 19, height: 1000))
        #expect(state.updateScript == "window.__osDisplayFeatures && window.__osDisplayFeatures.update("
            + "{ posture: 'folded', segments: [{ left: 0.0, top: 0.0, width: 390.5, height: 1000.0 }, "
            + "{ left: 409.5, top: 0.0, width: 390.5, height: 1000.0 }] })")
    }
}

import Foundation

internal struct DisplayFeaturesState: Equatable {
    static let continuous = "continuous"
    static let folded = "folded"

    // Device-level, unlike posture: true once a division has been reported on this device.
    let foldable: Bool
    let posture: String
    let segments: [CGRect]

    static func compute(bounds: CGSize, division: CGRect?, foldable: Bool = false) -> DisplayFeaturesState {
        let whole = CGRect(origin: .zero, size: bounds)
        guard let division else {
            return DisplayFeaturesState(foldable: foldable, posture: continuous, segments: [whole])
        }

        if division.height > division.width && division.minX > 0 && division.maxX < bounds.width {
            return DisplayFeaturesState(foldable: foldable, posture: folded, segments: [
                CGRect(x: 0, y: 0, width: division.minX, height: bounds.height),
                CGRect(x: division.maxX, y: 0, width: bounds.width - division.maxX, height: bounds.height)
            ])
        }
        if division.width >= division.height && division.minY > 0 && division.maxY < bounds.height {
            return DisplayFeaturesState(foldable: foldable, posture: folded, segments: [
                CGRect(x: 0, y: 0, width: bounds.width, height: division.minY),
                CGRect(x: 0, y: division.maxY, width: bounds.width, height: bounds.height - division.maxY)
            ])
        }
        return DisplayFeaturesState(foldable: foldable, posture: continuous, segments: [whole])
    }

    // The polyfill reads a single segment from the live viewport, so its size is not part of the layout.
    func hasSameLayout(as other: DisplayFeaturesState) -> Bool {
        foldable == other.foldable && posture == other.posture
            && (segments == other.segments || (segments.count < 2 && other.segments.count < 2))
    }

    var json: String {
        json(segments: segments)
    }

    private var seedJSON: String {
        json(segments: segments.count > 1 ? segments : nil)
    }

    private func json(segments: [CGRect]?) -> String {
        var object: [String: Any] = ["foldable": foldable, "posture": posture]
        if let segments {
            object["segments"] = segments.map { segment in
                ["left": Double(segment.minX), "top": Double(segment.minY),
                 "width": Double(segment.width), "height": Double(segment.height)]
            }
        }
        guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]),
              let json = String(data: data, encoding: .utf8) else {
            return "null"
        }
        return json
    }

    var updateScript: String {
        "window.__osDisplayFeatures && window.__osDisplayFeatures.update(\(json))"
    }

    func documentStartScript(polyfill: String) -> String {
        "window.__osDisplayFeaturesNative = { getState: function () { return JSON.stringify(\(seedJSON)); } };\n"
            + polyfill
    }
}

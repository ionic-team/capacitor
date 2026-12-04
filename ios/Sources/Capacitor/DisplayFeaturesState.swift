import CoreGraphics

internal struct DisplayFeaturesState: Equatable {
    static let continuous = "continuous"
    static let folded = "folded"

    let posture: String
    let segments: [CGRect]

    static func compute(bounds: CGSize, division: CGRect?) -> DisplayFeaturesState {
        let whole = CGRect(origin: .zero, size: bounds)
        guard let division else {
            return DisplayFeaturesState(posture: continuous, segments: [whole])
        }

        if division.height > division.width && division.minX > 0 && division.maxX < bounds.width {
            return DisplayFeaturesState(posture: folded, segments: [
                CGRect(x: 0, y: 0, width: division.minX, height: bounds.height),
                CGRect(x: division.maxX, y: 0, width: bounds.width - division.maxX, height: bounds.height)
            ])
        }
        if division.width >= division.height && division.minY > 0 && division.maxY < bounds.height {
            return DisplayFeaturesState(posture: folded, segments: [
                CGRect(x: 0, y: 0, width: bounds.width, height: division.minY),
                CGRect(x: 0, y: division.maxY, width: bounds.width, height: bounds.height - division.maxY)
            ])
        }
        return DisplayFeaturesState(posture: folded, segments: [whole])
    }

    var updateScript: String {
        let segmentList = segments.map { segment in
            "{ left: \(Double(segment.minX)), top: \(Double(segment.minY)), "
                + "width: \(Double(segment.width)), height: \(Double(segment.height)) }"
        }
        let update = "{ posture: '\(posture)', segments: [\(segmentList.joined(separator: ", "))] }"
        return "window.__osDisplayFeatures && window.__osDisplayFeatures.update(\(update))"
    }
}

import Foundation

extension InstanceConfiguration {
    @objc public var appStartFileURL: URL {
        if let path = appStartPath {
            return appLocation.appendingPathComponent(path)
        }
        return appLocation
    }

    @objc public var appStartServerURL: URL {
        if let path = appStartPath {
            return serverURL.appendingPathComponent(path)
        }
        return serverURL
    }

    @objc public var errorPathURL: URL? {
        guard let errorPath = errorPath else {
            return nil
        }

        return localURL.appendingPathComponent(errorPath)
    }

    @objc public func getPluginConfig(_ pluginId: String) -> PluginConfig {
        if let cfg = (pluginConfigurations as? JSObject)?[keyPath: KeyPath("\(pluginId)")] as? JSObject {
            return PluginConfig(config: cfg)
        }
        return PluginConfig(config: JSObject())
    }

    @objc public func shouldAllowNavigation(to host: String) -> Bool {
        for hostname in allowedNavigationHostnames {
            if doesHost(host, match: hostname) {
                return true
            }
        }
        return false
    }

    // The app's own URLs (server.url and the local URL) matching an origin. The port counts, as it did with the old
    // prefix match; nil or 0 is the scheme's default port.
    func appURLs(scheme: String?, host: String?, port: Int?) -> [URL] {
        return [serverURL, localURL].filter {
            $0.scheme?.lowercased() == scheme?.lowercased() && $0.host?.lowercased() == host?.lowercased() &&
                Self.effectivePort($0.port, scheme: $0.scheme) == Self.effectivePort(port, scheme: scheme)
        }
    }

    // MARK: - Private

    private static func effectivePort(_ port: Int?, scheme: String?) -> Int? {
        if let port = port, port != 0 {
            return port
        }
        return ["http": 80, "https": 443][scheme?.lowercased() ?? ""]
    }

    private func doesHost(_ host: String, match pattern: String) -> Bool {
        // bail early in the simple case
        if pattern == "*" {
            return true
        }
        // break apart the pieces
        var hostComponents = host.lowercased().split(separator: ".")
        var patternComponents = pattern.lowercased().split(separator: ".")
        guard hostComponents.count == patternComponents.count else {
            return false
        }
        // remove any wildcard segments
        for wildcard in patternComponents.enumerated().reversed().filter({ $0.element == "*" }) {
            hostComponents.remove(at: wildcard.offset)
            patternComponents.remove(at: wildcard.offset)
        }
        // match with what's left
        return hostComponents == patternComponents
    }
}

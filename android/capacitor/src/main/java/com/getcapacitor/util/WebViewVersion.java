package com.getcapacitor.util;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads the Chromium major version of the installed WebView.
 *
 * <p>The package {@code versionName} is not always the Chromium version: some WebViews
 * (for example Cromite-based builds) report a version name such as {@code 1.0.0} while
 * running a recent Chromium. The default user agent still carries the real version as
 * {@code Chrome/NNN}, so it is used as a fallback and the higher of the two wins.
 */
public class WebViewVersion {

    private static final Pattern VERSION_NAME_PATTERN = Pattern.compile("\\d+");
    private static final Pattern USER_AGENT_PATTERN = Pattern.compile("Chrome/(\\d+)");

    private WebViewVersion() {}

    public static int parseMajorVersion(String versionName, String userAgent) {
        return Math.max(parseFirstNumber(versionName, VERSION_NAME_PATTERN), parseFirstNumber(userAgent, USER_AGENT_PATTERN));
    }

    private static int parseFirstNumber(String value, Pattern pattern) {
        if (value == null) {
            return 0;
        }

        Matcher matcher = pattern.matcher(value);
        if (!matcher.find()) {
            return 0;
        }

        try {
            return Integer.parseInt(matcher.group(matcher.groupCount()));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}

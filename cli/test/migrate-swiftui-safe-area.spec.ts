import { mkdirpSync, readFileSync, writeFileSync } from 'fs-extra';
import { join, resolve } from 'path';

import type { Config } from '../src/definitions';
import { __testables, migrateToSwiftUI } from '../src/tasks/migrate-swiftui';

import { mktmp } from './util';

const { ensureContainerSafeArea } = __testables;

const REPO_ROOT = resolve(__dirname, '..', '..');
const PRE_SWIFTUI_PBXPROJ = resolve(__dirname, 'fixtures/pre-swiftui-project.pbxproj');

jest.mock('../src/util/template', () => ({
  extractTemplate: async (_archivePath: string, dir: string) => {
    const appDir = join(dir, 'App', 'App');
    mkdirpSync(appDir);
    for (const name of ['App.swift', 'AppDelegate.swift', 'CapacitorView.swift', 'SceneDelegate.swift']) {
      writeFileSync(join(appDir, name), readFileSync(resolve(REPO_ROOT, 'ios-spm-template/App/App', name), 'utf-8'));
    }
  },
}));

const STOCK_9_0_APP_SWIFT = `import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
`;

const SWIFTUI_INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>UILaunchStoryboardName</key>
  <string>LaunchScreen</string>
  <key>UIApplicationSceneManifest</key>
  <dict>
    <key>UIApplicationSupportsMultipleScenes</key>
    <false/>
  </dict>
</dict>
</plist>
`;

const PRE_SWIFTUI_INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>UILaunchStoryboardName</key>
  <string>LaunchScreen</string>
  <key>UIMainStoryboardFile</key>
  <string>Main</string>
  <key>UIApplicationSceneManifest</key>
  <dict>
    <key>UIApplicationSupportsMultipleScenes</key>
    <false/>
    <key>UISceneConfigurations</key>
    <dict>
      <key>UIWindowSceneSessionRoleApplication</key>
      <array>
        <dict>
          <key>UISceneConfigurationName</key>
          <string>Default Configuration</string>
          <key>UISceneDelegateClassName</key>
          <string>$(PRODUCT_MODULE_NAME).SceneDelegate</string>
        </dict>
      </array>
    </dict>
  </dict>
</dict>
</plist>
`;

const APP_DELEGATE_8_5 = `import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        return true
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
`;

function templateSource(name: string): string {
  return readFileSync(resolve(REPO_ROOT, 'ios-spm-template/App/App', name), 'utf-8');
}

describe('iOS SwiftUI templates keyboard safe area', () => {
  it.each([['ios-spm-template/App/App/App.swift'], ['ios-pods-template/App/App/App.swift']])(
    'uses .ignoresSafeArea(.container) in %s',
    (templatePath) => {
      const source = readFileSync(resolve(REPO_ROOT, templatePath), 'utf-8');

      expect(source).toContain('.ignoresSafeArea(.container)');
      expect(source).not.toMatch(/\.ignoresSafeArea\(\s*\)/);
      expect(ensureContainerSafeArea(source)).toBe(source);
    },
  );
});

describe('ensureContainerSafeArea', () => {
  it('narrows bare .ignoresSafeArea() on CapacitorView() to .container', () => {
    const patched = ensureContainerSafeArea(STOCK_9_0_APP_SWIFT);

    expect(patched).toContain('CapacitorView()\n                .ignoresSafeArea(.container)');
    expect(patched).not.toMatch(/\.ignoresSafeArea\(\s*\)/);
  });

  it('handles inline CapacitorView().ignoresSafeArea() forms', () => {
    const inline = '        WindowGroup { CapacitorView().ignoresSafeArea() }\n';

    expect(ensureContainerSafeArea(inline)).toBe(
      '        WindowGroup { CapacitorView().ignoresSafeArea(.container) }\n',
    );
  });

  it('is idempotent once narrowed', () => {
    const once = ensureContainerSafeArea(STOCK_9_0_APP_SWIFT);

    expect(ensureContainerSafeArea(once)).toBe(once);
  });

  it.each([
    ['explicit .all', '.ignoresSafeArea(.all)'],
    ['explicit edges', '.ignoresSafeArea(.container, edges: .top)'],
    ['explicit keyboard', '.ignoresSafeArea(.keyboard)'],
  ])('preserves developer-specified safe-area arguments (%s)', (_label, modifier) => {
    const custom = STOCK_9_0_APP_SWIFT.replace('.ignoresSafeArea()', modifier);

    expect(ensureContainerSafeArea(custom)).toBe(custom);
  });

  it('does not modify unrelated views or commented-out code', () => {
    const custom = `import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    var body: some Scene {
        WindowGroup {
            ZStack {
                Color.black
                    .ignoresSafeArea()
                // CapacitorView().ignoresSafeArea()
                CapacitorView()
                    // .ignoresSafeArea()
                    .ignoresSafeArea(.container)
            }
        }
    }
}
`;

    expect(ensureContainerSafeArea(custom)).toBe(custom);
  });
});

describe('migrateToSwiftUI keyboard safe area', () => {
  let tmpDir: any;
  let targetDir: string;
  let pbxprojPath: string;
  let config: Config;

  beforeEach(async () => {
    tmpDir = await mktmp();

    const platformDir = join(tmpDir.path, 'ios');
    const xcodeProjDir = join(platformDir, 'App', 'App.xcodeproj');
    targetDir = join(platformDir, 'App', 'App');
    pbxprojPath = join(xcodeProjDir, 'project.pbxproj');

    mkdirpSync(join(targetDir, 'Base.lproj'));
    mkdirpSync(xcodeProjDir);
    writeFileSync(pbxprojPath, readFileSync(PRE_SWIFTUI_PBXPROJ, 'utf-8'));

    config = {
      ios: {
        platformDirAbs: platformDir,
        nativeTargetDirAbs: targetDir,
        nativeXcodeProjDirAbs: xcodeProjDir,
        packageManager: 'SPM',
      },
      cli: { assetsDirAbs: join(tmpDir.path, 'assets') },
    } as unknown as Config;
    mkdirpSync(join(tmpDir.path, 'assets'));
  });

  afterEach(() => {
    tmpDir.cleanupCallback();
  });

  it('writes App.swift with .ignoresSafeArea(.container) on a fresh migration', async () => {
    writeFileSync(join(targetDir, 'Info.plist'), PRE_SWIFTUI_INFO_PLIST);
    writeFileSync(join(targetDir, 'AppDelegate.swift'), APP_DELEGATE_8_5);
    writeFileSync(join(targetDir, 'Base.lproj', 'Main.storyboard'), '<document/>\n');

    await migrateToSwiftUI(config);

    const appSwift = readFileSync(join(targetDir, 'App.swift'), 'utf-8');
    expect(appSwift).toContain('.ignoresSafeArea(.container)');
    expect(appSwift).not.toMatch(/\.ignoresSafeArea\(\s*\)/);
  });

  it('updates App.swift when re-running migrate on an already migrated project', async () => {
    writeFileSync(join(targetDir, 'Info.plist'), SWIFTUI_INFO_PLIST);
    writeFileSync(join(targetDir, 'App.swift'), STOCK_9_0_APP_SWIFT);
    writeFileSync(join(targetDir, 'CapacitorView.swift'), templateSource('CapacitorView.swift'));
    writeFileSync(join(targetDir, 'AppDelegate.swift'), templateSource('AppDelegate.swift'));
    writeFileSync(join(targetDir, 'SceneDelegate.swift'), templateSource('SceneDelegate.swift'));

    await migrateToSwiftUI(config);

    const afterFirst = readFileSync(join(targetDir, 'App.swift'), 'utf-8');
    expect(afterFirst).toContain('.ignoresSafeArea(.container)');
    expect(afterFirst).not.toMatch(/\.ignoresSafeArea\(\s*\)/);

    await migrateToSwiftUI(config);
    expect(readFileSync(join(targetDir, 'App.swift'), 'utf-8')).toBe(afterFirst);
  });

  it('updates an existing App.swift when resuming a partially migrated project', async () => {
    writeFileSync(join(targetDir, 'Info.plist'), PRE_SWIFTUI_INFO_PLIST);
    writeFileSync(join(targetDir, 'App.swift'), STOCK_9_0_APP_SWIFT);
    writeFileSync(join(targetDir, 'AppDelegate.swift'), APP_DELEGATE_8_5);

    await migrateToSwiftUI(config);

    const appSwift = readFileSync(join(targetDir, 'App.swift'), 'utf-8');
    expect(appSwift).toContain('.ignoresSafeArea(.container)');
    expect(appSwift).not.toMatch(/\.ignoresSafeArea\(\s*\)/);
  });
});

import { copySync, ensureDirSync, existsSync, mkdtempSync, readFileSync, removeSync, writeFileSync } from 'fs-extra';
import { tmpdir } from 'os';
import { resolve } from 'path';

import * as common from '../src/common';
import type { Config } from '../src/definitions';
import { logger } from '../src/log';
import { __testables, migrateToSwiftUI } from '../src/tasks/migrate-swiftui';
import * as template from '../src/util/template';
import * as xcode from '../src/util/xcode';

const { getStoryboardBridgeSubclass, useBridgeSubclass } = __testables;

// The 8.x template's Main.storyboard, which cap migrate removes.
const STOCK_STORYBOARD = readFileSync(resolve(__dirname, 'fixtures/pre-swiftui-main.storyboard'), 'utf-8');
const TEMPLATE_CAPACITOR_VIEW = readFileSync(
  resolve(__dirname, '../../ios-spm-template/App/App/CapacitorView.swift'),
  'utf-8',
);

describe('getStoryboardBridgeSubclass', () => {
  it('returns null for the stock 8.x storyboard', () => {
    expect(getStoryboardBridgeSubclass(STOCK_STORYBOARD)).toBeNull();
  });

  it('returns the custom class of the initial view controller', () => {
    const custom = STOCK_STORYBOARD.replace(
      'customClass="CAPBridgeViewController" customModule="Capacitor"',
      'customClass="MyViewController" customModule="App" customModuleProvider="target"',
    );
    expect(getStoryboardBridgeSubclass(custom)).toEqual({ className: 'MyViewController' });
  });

  it('matches an initial controller id on a separate line', () => {
    const storyboard = '<document initialViewController="x"><viewController\nid="x" customClass="Bridge"/></document>';
    expect(getStoryboardBridgeSubclass(storyboard)).toEqual({ className: 'Bridge' });
  });

  it('returns null when there is no initial view controller', () => {
    expect(getStoryboardBridgeSubclass('<document><viewController id="x" customClass="Other"/></document>')).toBeNull();
  });
});

describe('useBridgeSubclass', () => {
  it.each(['spm', 'pods'])('creates the subclass with public base types in the %s template', (manager) => {
    const view = readFileSync(resolve(__dirname, `../../ios-${manager}-template/App/App/CapacitorView.swift`), 'utf-8');
    const result = useBridgeSubclass(view, { className: 'MyViewController' });
    expect(result).toContain('-> CAPBridgeViewController {');
    expect(result).toContain('        MyViewController()');
    expect(result).toContain('_ vc: CAPBridgeViewController,');
  });

  it.each([
    ['customModule="App" customModuleProvider="target"', ''],
    ['customModule="Capacitor"', ''],
    ['customModule="MyBridgeKit"', 'import MyBridgeKit\n'],
    ['customModule="My-BridgeKit"', ''],
    ['customModule="SwiftUI"', ''],
    ['', ''],
  ])('imports only a missing external module for %s', (attributes, extraImport) => {
    const storyboard = STOCK_STORYBOARD.replace(
      'customClass="CAPBridgeViewController" customModule="Capacitor"',
      `customClass="MyViewController" ${attributes}`,
    );
    const bridge = getStoryboardBridgeSubclass(storyboard)!;
    expect(useBridgeSubclass(TEMPLATE_CAPACITOR_VIEW, bridge)).toBe(
      TEMPLATE_CAPACITOR_VIEW.replace('import Capacitor\n', `import Capacitor\n${extraImport}`).replace(
        'CAPBridgeViewController()',
        bridge.moduleName ? `${bridge.moduleName}.MyViewController()` : 'MyViewController()',
      ),
    );
  });
});

describe('migrateToSwiftUI storyboard fallback', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(resolve(tmpdir(), 'capacitor-swiftui-storyboard-'));
    writeFileSync(
      resolve(directory, 'AppDelegate.swift'),
      '@UIApplicationMain\nclass AppDelegate: UIResponder, UIApplicationDelegate {\nvar window: UIWindow?\n}\n',
    );
    jest.spyOn(logger, 'info').mockImplementation(() => undefined);
    jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    jest.spyOn(template, 'extractTemplate').mockImplementation(async (_archive, destination) => {
      copySync(resolve(__dirname, '../../ios-spm-template'), destination);
    });
    jest.spyOn(common, 'runTask').mockImplementation(async (title, task) => {
      if (title === 'Writing App.swift, CapacitorView.swift and SceneDelegate.swift.') return task();
      return undefined as never;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    removeSync(directory);
  });

  it.each([
    ['indirect', 'class MyViewController: Parent {}', '', 'MyViewController()', ''],
    [
      'plain',
      '// class MyViewController: CAPBridgeViewController {}\nclass MyViewController: UIViewController {}',
      '',
      'CAPBridgeViewController()',
      'not carried over',
    ],
    ['missing', '', '', 'CAPBridgeViewController()', 'Could not resolve MyViewController'],
    ['unknown base', 'class MyViewController: Unknown {}', '', 'CAPBridgeViewController()', 'Could not resolve'],
    [
      'Objective-C',
      '@interface MyViewController : UIViewController @end',
      '',
      'CAPBridgeViewController()',
      'SWIFT_OBJC_BRIDGING_HEADER',
    ],
    [
      'external',
      'class MyViewController: UIViewController {}',
      'customModule="BridgeKit"',
      'BridgeKit.MyViewController()',
      'Could not verify',
    ],
    [
      'coder',
      'class MyViewController: CAPBridgeViewController { required init?(coder: NSCoder) { super.init(coder: coder) } }',
      '',
      'CAPBridgeViewController()',
      'Keeping Main.storyboard',
    ],
    [
      'both initializers',
      'class MyViewController: CAPBridgeViewController { init() { super.init(nibName: nil, bundle: nil) } required init?(coder: NSCoder) { super.init(coder: coder) } }',
      '',
      'MyViewController()',
      '',
    ],
  ])('migrates a controller with %s declaration', async (kind, source, attributes, constructor, warning) => {
    ensureDirSync(resolve(directory, 'Base.lproj'));
    const path = resolve(directory, 'Base.lproj/Main.storyboard');
    writeFileSync(
      path,
      STOCK_STORYBOARD.replace(
        'customClass="CAPBridgeViewController" customModule="Capacitor"',
        `customClass="MyViewController" ${attributes}`,
      ),
    );
    writeFileSync(resolve(directory, kind === 'Objective-C' ? 'Host.h' : 'Bridge.swift'), source);
    writeFileSync(resolve(directory, 'Parent.swift'), 'class Parent: Capacitor.CAPBridgeViewController {}');
    jest.spyOn(xcode, 'removeStoryboardFromAppTarget').mockImplementation(() => ({ removed: true }));
    jest.mocked(common.runTask).mockImplementation(async (title, task) => {
      if (title.startsWith('Writing App.swift') || title.startsWith('Removing the leftover')) return task();
      return undefined as never;
    });
    await migrateToSwiftUI({
      cli: { assetsDirAbs: directory },
      ios: {
        nativeTargetDirAbs: directory,
        nativeXcodeProjDirAbs: directory,
        platformDirAbs: directory,
        packageManager: Promise.resolve('SPM'),
      },
    } as Config);
    expect(existsSync(path)).toBe(kind === 'coder');
    const view = readFileSync(resolve(directory, 'CapacitorView.swift'), 'utf-8');
    expect(view).toBe(
      TEMPLATE_CAPACITOR_VIEW.replace('CAPBridgeViewController()', constructor).replace(
        'import Capacitor',
        attributes ? 'import Capacitor\nimport BridgeKit' : 'import Capacitor',
      ),
    );
    if (warning) {
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining(warning));
      expect(logger.info).not.toHaveBeenCalledWith(expect.stringContaining('uses your MyViewController'));
    } else {
      expect(logger.warn).not.toHaveBeenCalledWith(expect.stringContaining('MyViewController'));
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining('uses your MyViewController'));
    }
  });

  it.each([
    ['stock bridge', STOCK_STORYBOARD, TEMPLATE_CAPACITOR_VIEW, false, false],
    [
      'custom bridge',
      STOCK_STORYBOARD.replace('customClass="CAPBridgeViewController"', 'customClass="MyViewController"'),
      TEMPLATE_CAPACITOR_VIEW,
      false,
      true,
    ],
    [
      'custom bridge with an unmatched template',
      STOCK_STORYBOARD.replace('customClass="CAPBridgeViewController"', 'customClass="MyViewController"'),
      TEMPLATE_CAPACITOR_VIEW.replace('CAPBridgeViewController()', 'OtherViewController()'),
      true,
      false,
    ],
    ['unrecognized storyboard', '<document/>', TEMPLATE_CAPACITOR_VIEW, true, false],
    ['missing storyboard', undefined, TEMPLATE_CAPACITOR_VIEW, true, false],
  ])('%s', async (_name, storyboard, capacitorView, warns, informs) => {
    ensureDirSync(resolve(directory, 'Base.lproj'));
    if (storyboard !== undefined) {
      writeFileSync(resolve(directory, 'Base.lproj/Main.storyboard'), storyboard);
    }
    writeFileSync(resolve(directory, 'Bridge.swift'), 'class MyViewController: CAPBridgeViewController {}');
    jest.mocked(template.extractTemplate).mockImplementation(async (_archive, destination) => {
      copySync(resolve(__dirname, '../../ios-spm-template'), destination);
      writeFileSync(resolve(destination, 'App/App/CapacitorView.swift'), capacitorView);
    });

    await migrateToSwiftUI({
      cli: { assetsDirAbs: directory },
      ios: { nativeTargetDirAbs: directory, platformDirAbs: directory, packageManager: Promise.resolve('SPM') },
    } as Config);

    const warning = expect.stringContaining('that was not carried over.');
    const info = expect.stringContaining('CapacitorView.swift uses your MyViewController');
    if (warns) expect(logger.warn).toHaveBeenCalledWith(warning);
    else expect(logger.warn).not.toHaveBeenCalledWith(warning);
    if (informs) expect(logger.info).toHaveBeenCalledWith(info);
    else expect(logger.info).not.toHaveBeenCalledWith(info);
    expect(readFileSync(resolve(directory, 'CapacitorView.swift'), 'utf-8')).toBe(
      informs ? useBridgeSubclass(capacitorView, { className: 'MyViewController' }) : capacitorView,
    );
  });

  it.each([
    ['MyViewController', true],
    ['CAPBridgeViewController', false],
  ])('keeps existing app files and writes SceneDelegate.swift for %s', async (className, warns) => {
    ensureDirSync(resolve(directory, 'Base.lproj'));
    writeFileSync(
      resolve(directory, 'Base.lproj/Main.storyboard'),
      STOCK_STORYBOARD.replace('customClass="CAPBridgeViewController"', `customClass="${className}"`),
    );
    writeFileSync(resolve(directory, 'App.swift'), '// existing app');
    writeFileSync(resolve(directory, 'CapacitorView.swift'), '// existing view');

    await migrateToSwiftUI({
      cli: { assetsDirAbs: directory },
      ios: { nativeTargetDirAbs: directory, platformDirAbs: directory, packageManager: Promise.resolve('SPM') },
    } as Config);

    expect(logger.warn).toHaveBeenCalledWith('App.swift already exists, skipping.');
    expect(logger.warn).toHaveBeenCalledWith('CapacitorView.swift already exists, skipping.');
    if (warns)
      expect(logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('(MyViewController) that was not carried over.'),
      );
    else expect(logger.warn).not.toHaveBeenCalledWith(expect.stringContaining('Main.storyboard'));
    expect(logger.info).not.toHaveBeenCalledWith(expect.stringContaining('uses your MyViewController'));
    expect(readFileSync(resolve(directory, 'App.swift'), 'utf-8')).toBe('// existing app');
    expect(readFileSync(resolve(directory, 'CapacitorView.swift'), 'utf-8')).toBe('// existing view');
    expect(readFileSync(resolve(directory, 'SceneDelegate.swift'), 'utf-8')).toBe(
      readFileSync(resolve(__dirname, '../../ios-spm-template/App/App/SceneDelegate.swift'), 'utf-8'),
    );
  });
});

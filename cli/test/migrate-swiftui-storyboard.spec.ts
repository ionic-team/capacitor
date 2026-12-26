import { copySync, ensureDirSync, mkdtempSync, readFileSync, removeSync, writeFileSync } from 'fs-extra';
import { tmpdir } from 'os';
import { resolve } from 'path';

import * as common from '../src/common';
import type { Config } from '../src/definitions';
import { logger } from '../src/log';
import { __testables, migrateToSwiftUI } from '../src/tasks/migrate-swiftui';
import * as template from '../src/util/template';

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
        'MyViewController()',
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

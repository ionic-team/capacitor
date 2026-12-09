import { copySync, ensureDirSync, mkdtempSync, readFileSync, removeSync, writeFileSync } from 'fs-extra';
import { tmpdir } from 'os';
import { resolve } from 'path';

import * as common from '../src/common';
import type { Config } from '../src/definitions';
import { logger } from '../src/log';
import { __testables, migrateToUIScene } from '../src/tasks/migrate-uiscene';
import * as template from '../src/util/template';

const { getStoryboardBridgeSubclass, useBridgeSubclass } = __testables;

const REPO_ROOT = resolve(__dirname, '..', '..');
const SHIPPED_STORYBOARD = readFileSync(
  resolve(REPO_ROOT, 'ios-spm-template/App/App/Base.lproj/Main.storyboard'),
  'utf-8',
);
const SHIPPED_SCENE_DELEGATE = readFileSync(
  resolve(REPO_ROOT, 'ios-spm-template/App/App/SceneDelegate.swift'),
  'utf-8',
);

describe('getStoryboardBridgeSubclass', () => {
  it('returns null for the shipped storyboard', () => {
    expect(getStoryboardBridgeSubclass(SHIPPED_STORYBOARD)).toBeNull();
  });

  it('returns the custom class of the initial view controller', () => {
    const custom = SHIPPED_STORYBOARD.replace(
      'customClass="CAPBridgeViewController" customModule="Capacitor"',
      'customClass="MyViewController" customModule="App" customModuleProvider="target"',
    );
    expect(getStoryboardBridgeSubclass(custom)).toBe('MyViewController');
  });

  it('returns null when there is no initial view controller', () => {
    expect(getStoryboardBridgeSubclass('<document><viewController id="x" customClass="Other"/></document>')).toBeNull();
  });
});

describe('useBridgeSubclass', () => {
  it('swaps the root view controller in the shipped SceneDelegate', () => {
    const result = useBridgeSubclass(SHIPPED_SCENE_DELEGATE, 'MyViewController');
    expect(result).toContain('window?.rootViewController = MyViewController()');
    expect(result).not.toContain('CAPBridgeViewController()');
  });
});

describe('migrateToUIScene storyboard fallback', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(resolve(tmpdir(), 'capacitor-storyboard-'));
    jest.spyOn(logger, 'info').mockImplementation(() => undefined);
    jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    jest.spyOn(template, 'extractTemplate').mockImplementation(async (_archive, destination) => {
      copySync(resolve(REPO_ROOT, 'ios-spm-template'), destination);
    });
    jest.spyOn(common, 'runTask').mockImplementation(async (title, task) => {
      if (title === 'Writing SceneDelegate.swift.') return task();
      return undefined as never;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    removeSync(directory);
  });

  it.each([
    ['stock bridge', SHIPPED_STORYBOARD, SHIPPED_SCENE_DELEGATE, false, false],
    [
      'custom bridge',
      SHIPPED_STORYBOARD.replace('customClass="CAPBridgeViewController"', 'customClass="MyViewController"'),
      SHIPPED_SCENE_DELEGATE,
      false,
      true,
    ],
    [
      'custom bridge with an unmatched template',
      SHIPPED_STORYBOARD.replace('customClass="CAPBridgeViewController"', 'customClass="MyViewController"'),
      SHIPPED_SCENE_DELEGATE.replace('CAPBridgeViewController()', 'OtherViewController()'),
      true,
      false,
    ],
    ['unrecognized storyboard', '<document/>', SHIPPED_SCENE_DELEGATE, true, false],
    ['missing storyboard', undefined, SHIPPED_SCENE_DELEGATE, true, false],
  ])('%s', async (_name, storyboard, sceneDelegate, warns, informs) => {
    ensureDirSync(resolve(directory, 'Base.lproj'));
    if (storyboard !== undefined) {
      writeFileSync(resolve(directory, 'Base.lproj/Main.storyboard'), storyboard);
    }
    jest.mocked(template.extractTemplate).mockImplementation(async (_archive, destination) => {
      copySync(resolve(REPO_ROOT, 'ios-spm-template'), destination);
      writeFileSync(resolve(destination, 'App/App/SceneDelegate.swift'), sceneDelegate);
    });

    await migrateToUIScene({
      cli: { assetsDirAbs: directory },
      ios: { nativeTargetDirAbs: directory, platformDirAbs: directory, packageManager: Promise.resolve('SPM') },
    } as Config);

    const warning = expect.stringContaining('that was not carried over.');
    const info = expect.stringContaining('uses your MyViewController');
    if (warns) expect(logger.warn).toHaveBeenCalledWith(warning);
    else expect(logger.warn).not.toHaveBeenCalledWith(warning);
    if (informs) expect(logger.info).toHaveBeenCalledWith(info);
    else expect(logger.info).not.toHaveBeenCalledWith(info);
    const result = readFileSync(resolve(directory, 'SceneDelegate.swift'), 'utf-8');
    expect(result).toBe(informs ? useBridgeSubclass(sceneDelegate, 'MyViewController') : sceneDelegate);
  });
});

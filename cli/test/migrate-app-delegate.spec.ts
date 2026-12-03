import { readFileSync, writeFileSync } from 'fs-extra';
import { join } from 'path';

import { logger } from '../src/log';
import { __testables } from '../src/tasks/migrate';

import { mktmp } from './util';

const { updateAppDelegate } = __testables;

const UIKIT_APP_DELEGATE = `import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {
}
`;

// What the SwiftUI migration leaves behind: the entry point moved to the App struct.
const SWIFTUI_APP_DELEGATE = `import UIKit

class AppDelegate: NSObject, UIApplicationDelegate {
}
`;

describe('updateAppDelegate', () => {
  let tmpDir: any;
  let filename: string;
  let errorSpy: jest.SpyInstance;

  beforeEach(async () => {
    errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    tmpDir = await mktmp();
    filename = join(tmpDir.path, 'AppDelegate.swift');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    tmpDir.cleanupCallback();
  });

  it('replaces @UIApplicationMain with @main', async () => {
    writeFileSync(filename, UIKIT_APP_DELEGATE);

    await updateAppDelegate(filename);

    const result = readFileSync(filename, 'utf-8');
    expect(result).toContain('@main');
    expect(result).not.toContain('@UIApplicationMain');
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('leaves an already-updated @main AppDelegate alone', async () => {
    const source = UIKIT_APP_DELEGATE.replace('@UIApplicationMain', '@main');
    writeFileSync(filename, source);

    await updateAppDelegate(filename);

    expect(readFileSync(filename, 'utf-8')).toBe(source);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('does not error on an AppDelegate already migrated to SwiftUI (no entry-point attribute)', async () => {
    writeFileSync(filename, SWIFTUI_APP_DELEGATE);

    await updateAppDelegate(filename);

    expect(readFileSync(filename, 'utf-8')).toBe(SWIFTUI_APP_DELEGATE);
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

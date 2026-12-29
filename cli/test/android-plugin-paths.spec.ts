import { mkdirp, readFile, remove, symlink, writeJSON } from 'fs-extra';
import { dirname, join } from 'path';

import { getAndroidPlugins } from '../src/android/common';
import { installGradlePlugins } from '../src/android/update';
import type { Config } from '../src/definitions';
import { getPlugins } from '../src/plugin';

import { mktmp } from './util';

describe('Android project paths', () => {
  let tmp: Awaited<ReturnType<typeof mktmp>>;

  beforeEach(async () => {
    tmp = await mktmp();
  });

  afterEach(() => remove(tmp.path));

  const inStore = (name: string) => join(tmp.path, 'store', name, '0a1b2c', 'node_modules', name);

  // `modules` is the directory holding the node_modules the packages are linked from
  async function settingsGradle(rootDir: string, modules: string, locate = inStore): Promise<string> {
    const packages = {
      '@capacitor/android': {},
      '@capacitor/app': { capacitor: { android: { src: 'android' } } },
    };
    for (const [name, manifest] of Object.entries(packages)) {
      const location = locate(name);
      const entry = join(modules, 'node_modules', name);
      await mkdirp(location);
      await writeJSON(join(location, 'package.json'), { name, version: '9.0.0', ...manifest });
      await mkdirp(dirname(entry));
      await symlink(location, entry);
    }

    const platformDirAbs = join(rootDir, 'android');
    const appDirAbs = join(platformDirAbs, 'app');
    await mkdirp(appDirAbs);
    const config = {
      app: { rootDir, extConfig: {}, forceCordova: true, package: { dependencies: packages } },
      android: { platformDirAbs, appDirAbs, cordovaPluginsDirAbs: join(platformDirAbs, 'cordova-plugins') },
    } as unknown as Config;

    await installGradlePlugins(config, await getAndroidPlugins(await getPlugins(config, 'android')), []);

    return readFile(join(platformDirAbs, 'capacitor.settings.gradle'), 'utf-8');
  }

  it('go through node_modules when the packages are linked from a store outside the app', async () => {
    const app = join(tmp.path, 'app');

    const settings = await settingsGradle(app, app);

    expect(settings).toContain("new File('../node_modules/@capacitor/android/capacitor')");
    expect(settings).toContain("new File('../node_modules/@capacitor/android/capacitor-cordova')");
    expect(settings).toContain("new File('../node_modules/@capacitor/app/android')");
    expect(settings).not.toContain('store');
  });

  it('go through the node_modules of a parent directory when the packages are hoisted', async () => {
    const workspace = join(tmp.path, 'workspace');

    const settings = await settingsGradle(join(workspace, 'apps', 'mobile'), workspace);

    expect(settings).toContain("new File('../../../node_modules/@capacitor/android/capacitor')");
    expect(settings).toContain("new File('../../../node_modules/@capacitor/app/android')");
    expect(settings).not.toContain('store');
  });

  it('lead to the checkout of a plugin linked from the same repository', async () => {
    const app = join(tmp.path, 'repo', 'example-app');
    const locate = (name: string) => (name === '@capacitor/app' ? join(tmp.path, 'repo', 'plugin') : inStore(name));

    const settings = await settingsGradle(app, app, locate);

    expect(settings).toContain("new File('../../plugin/android')");
  });
});

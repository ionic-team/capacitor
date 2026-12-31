import { copy, mkdirp, readFile, remove, writeFile } from 'fs-extra';
import { join } from 'path';

import { handleCordovaPluginsGradle, installGradlePlugins } from '../src/android/update';
import type { Config } from '../src/definitions';
import type { Plugin } from '../src/plugin';
import { PluginType } from '../src/plugin';

import { mktmp } from './util';

const PLUGINS_TEMPLATE_GRADLE = join(__dirname, '..', '..', 'capacitor-cordova-android-plugins', 'build.gradle');

const cordovaPlugin = {
  id: 'cordova-plugin-test',
  name: 'cordova-plugin-test',
  version: '1.0.0',
  rootPath: '',
  xml: { platform: [{ $: { name: 'android' } }] },
  android: { type: PluginType.Cordova, path: '' },
} as unknown as Plugin;

describe('flatDir repository for Cordova plugin libs', () => {
  let tmp: Awaited<ReturnType<typeof mktmp>>;
  let config: Config;
  let libsDir: string;

  const appBuildGradle = () => readFile(join(config.android.appDirAbs, 'capacitor.build.gradle'), 'utf-8');
  const pluginsBuildGradle = () => readFile(join(config.android.cordovaPluginsDirAbs, 'build.gradle'), 'utf-8');

  beforeEach(async () => {
    tmp = await mktmp();
    const rootDir = join(tmp.path, 'app');
    const platformDirAbs = join(rootDir, 'android');
    const appDirAbs = join(platformDirAbs, 'app');
    const cordovaPluginsDirAbs = join(platformDirAbs, 'capacitor-cordova-android-plugins');
    libsDir = join(cordovaPluginsDirAbs, 'src', 'main', 'libs');

    const capacitorAndroidDir = join(rootDir, 'node_modules', '@capacitor', 'android');
    await mkdirp(capacitorAndroidDir);
    await writeFile(join(capacitorAndroidDir, 'package.json'), '{ "name": "@capacitor/android" }');
    await mkdirp(appDirAbs);
    await mkdirp(cordovaPluginsDirAbs);
    await copy(PLUGINS_TEMPLATE_GRADLE, join(cordovaPluginsDirAbs, 'build.gradle'));

    config = {
      app: { rootDir, forceCordova: false },
      android: { platformDirAbs, appDirAbs, cordovaPluginsDirAbs, minVersion: '26' },
    } as unknown as Config;
  });

  afterEach(() => remove(tmp.path));

  it('is left out of both Gradle files when no Cordova plugin copied files into src/main/libs', async () => {
    await installGradlePlugins(config, [], [cordovaPlugin]);
    await handleCordovaPluginsGradle(config, [cordovaPlugin]);

    const app = await appBuildGradle();
    expect(app).not.toContain('flatDir');
    expect(app).toContain('apply from: "../capacitor-cordova-android-plugins/cordova.variables.gradle"');
    expect(app).toContain("implementation project(':capacitor-cordova-android-plugins')");

    const plugins = await pluginsBuildGradle();
    expect(plugins).not.toContain('flatDir');
    expect(plugins).toMatch(
      /repositories \{\s*google\(\)\s*mavenCentral\(\)\s*\/\/ CORDOVA PLUGIN LIBS REPOSITORY START/,
    );
  });

  it('is left out when src/main/libs exists but is empty', async () => {
    await mkdirp(libsDir);

    await installGradlePlugins(config, [], [cordovaPlugin]);
    await handleCordovaPluginsGradle(config, [cordovaPlugin]);

    expect(await appBuildGradle()).not.toContain('flatDir');
    expect(await pluginsBuildGradle()).not.toContain('flatDir');
  });

  it('is added to both Gradle files when a Cordova plugin copied an .aar into src/main/libs', async () => {
    await mkdirp(libsDir);
    await writeFile(join(libsDir, 'plugin-lib.aar'), '');

    await installGradlePlugins(config, [], [cordovaPlugin]);
    await handleCordovaPluginsGradle(config, [cordovaPlugin]);

    expect(await appBuildGradle()).toContain(`
repositories {
    flatDir{
        dirs '../capacitor-cordova-android-plugins/src/main/libs', 'libs'
    }
}

apply from: "../capacitor-cordova-android-plugins/cordova.variables.gradle"
`);
    expect(await pluginsBuildGradle()).toMatch(
      /mavenCentral\(\)\s*\/\/ CORDOVA PLUGIN LIBS REPOSITORY START\n {4}flatDir\{\n {8}dirs 'src\/main\/libs', 'libs'\n {4}\}\n {4}\/\/ CORDOVA PLUGIN LIBS REPOSITORY END\s*\}/,
    );
  });

  it('is left out when Cordova plugins copied only .jar files, which fileTree already includes', async () => {
    await mkdirp(libsDir);
    await writeFile(join(libsDir, 'plugin-lib.jar'), '');

    await installGradlePlugins(config, [], [cordovaPlugin]);
    await handleCordovaPluginsGradle(config, [cordovaPlugin]);

    expect(await appBuildGradle()).not.toContain('flatDir');
    expect(await pluginsBuildGradle()).not.toContain('flatDir');
    expect(await pluginsBuildGradle()).toContain("implementation fileTree(dir: 'src/main/libs', include: ['*.jar'])");
  });

  it("is added to the app's Gradle file only when the app's own libs folder has an .aar", async () => {
    const appLibsDir = join(config.android.appDirAbs, 'libs');
    await mkdirp(appLibsDir);
    await writeFile(join(appLibsDir, 'app-lib.aar'), '');

    await installGradlePlugins(config, [], [cordovaPlugin]);
    await handleCordovaPluginsGradle(config, [cordovaPlugin]);

    expect(await appBuildGradle()).toContain(
      "flatDir{\n        dirs '../capacitor-cordova-android-plugins/src/main/libs', 'libs'\n    }",
    );
    expect(await pluginsBuildGradle()).not.toContain('flatDir');
  });

  it('is never added for a Capacitor-only app', async () => {
    await mkdirp(libsDir);
    await writeFile(join(libsDir, 'plugin-lib.aar'), '');
    await mkdirp(join(config.android.appDirAbs, 'libs'));
    await writeFile(join(config.android.appDirAbs, 'libs', 'app-lib.aar'), '');

    await installGradlePlugins(config, [], []);

    const app = await appBuildGradle();
    expect(app).not.toContain('flatDir');
    expect(app).not.toContain('capacitor-cordova-android-plugins');
  });
});

describe('Cordova plugins Gradle template without Cordova support', () => {
  it('guards the post-build extras loop when cordova.variables.gradle was not generated', async () => {
    const plugins = await readFile(PLUGINS_TEMPLATE_GRADLE, 'utf-8');

    expect(plugins).toContain("if (project.hasProperty('cdvPluginPostBuildExtras')) {");
    expect(plugins).not.toMatch(/^for \(def func : cdvPluginPostBuildExtras\)/m);
  });
});

import { writeFileSync, readFileSync, existsSync } from 'fs-extra';
import { join } from 'path';
import { rimraf } from 'rimraf';
import { coerce, gte, lt, valid } from 'semver';

import c from '../colors';
import { getCoreVersion, runTask, checkJDKMajorVersion } from '../common';
import type { Config } from '../definitions';
import { fatal } from '../errors';
import { getMajoriOSVersion } from '../ios/common';
import { logger, logPrompt, logSuccess } from '../log';
import { deleteFolderRecursive } from '../util/fs';
import { getBlockedInstallScripts, hasBlockedCapacitorScripts, logBlockedInstallScripts } from '../util/npm';
import { ensureSPMGitignoreEntry } from '../util/spm';
import { runCommand } from '../util/subprocess';
import { extractTemplate } from '../util/template';

import { removeDebugXcconfig } from './migrate-debug-xcconfig';
import { migrateToEdgeToEdge } from './migrate-edge-to-edge';
import { migrateToSwiftUI } from './migrate-swiftui';
import { migrateToModernProject } from './migrate-to-modern-project';

let allDependencies: { [key: string]: any } = {};
const libs = ['@capacitor/core', '@capacitor/cli', '@capacitor/ios', '@capacitor/android'];
const plugins = [
  '@capacitor/action-sheet',
  '@capacitor/app',
  '@capacitor/app-launcher',
  '@capacitor/browser',
  '@capacitor/camera',
  '@capacitor/clipboard',
  '@capacitor/device',
  '@capacitor/dialog',
  '@capacitor/filesystem',
  '@capacitor/geolocation',
  '@capacitor/google-maps',
  '@capacitor/haptics',
  '@capacitor/keyboard',
  '@capacitor/local-notifications',
  '@capacitor/motion',
  '@capacitor/network',
  '@capacitor/preferences',
  '@capacitor/push-notifications',
  '@capacitor/screen-orientation',
  '@capacitor/screen-reader',
  '@capacitor/share',
  '@capacitor/splash-screen',
  '@capacitor/status-bar',
  '@capacitor/text-zoom',
  '@capacitor/toast',
];
const versionedPlugins: { [key: string]: string } = {
  '@capacitor/background-runner': '^4.0.0',
  '@capacitor/barcode-scanner': '^4.0.0',
  '@capacitor/calendar': '^2.0.0',
  '@capacitor/contacts': '^2.0.0',
  '@capacitor/file-transfer': '^3.0.0',
  '@capacitor/file-viewer': '^3.0.0',
  '@capacitor/health-fitness': '^2.0.0',
  '@capacitor/inappbrowser': '^5.0.0',
  '@capacitor/privacy-screen': '^3.0.0',
};

const coreVersion = '9.0.0';
const coreNPMVersion = valid(coreVersion) ? `^${coreVersion}` : 'next';
const pluginVersion = '^9.0.0';
const gradleVersion = '9.8.2';
const iOSVersion = '16';
let installFailed = false;
let scriptsBlocked = false;

// AGP 9 changed the defaults of these properties and Android Studio's AGP Upgrade Assistant
// writes them into gradle.properties as compatibility shims. Capacitor apps need none of them,
// most are deprecated and will be removed in AGP 10, and some (android.builtInKotlin,
// android.sdk.defaultTargetSdkToCompileSdkIfUnset) break a Capacitor 9 build.
const agpMigrationAssistantProperties = [
  'android.builtInKotlin',
  'android.defaults.buildfeatures.resvalues',
  'android.dependency.useConstraints',
  'android.enableAppCompileTimeRClass',
  'android.newDsl',
  'android.r8.optimizedResourceShrinking',
  'android.r8.strictFullModeForKeepRules',
  'android.sdk.defaultTargetSdkToCompileSdkIfUnset',
  'android.uniquePackageNames',
  'android.usesSdkInManifest.disallowed',
];

const jcenterLine = /^jcenter\(\)\s*(\/\/.*)?$/;

export async function migrateCommand(config: Config, noprompt: boolean, packagemanager: string): Promise<void> {
  if (config === null) {
    fatal('Config data missing');
  }

  const capMajor = await checkCapacitorMajorVersion(config);
  if (capMajor < 8) {
    fatal('Migrate can only be used on Capacitor 8, please use the CLI in Capacitor 8 to upgrade to 8 first');
  }

  const jdkMajor = await checkJDKMajorVersion();

  if (jdkMajor < 21) {
    logger.warn('Capacitor 9 requires JDK 21 or higher. Some steps may fail.');
  }

  const variablesAndClasspaths:
    | {
        variables: any;
        'com.android.tools.build:gradle': string;
        'com.google.gms:google-services': string;
      }
    | undefined = await getAndroidVariablesAndClasspaths(config);

  if (!variablesAndClasspaths) {
    fatal('Variable and Classpath info could not be read.');
  }

  allDependencies = {
    ...config.app.package.dependencies,
    ...config.app.package.devDependencies,
  };

  const monorepoWarning =
    'Please note this tool is not intended for use in a mono-repo environment, you should migrate manually instead. Refer to https://capacitorjs.com/docs/next/updating/9-0';

  logger.info(monorepoWarning);

  const { migrateconfirm } = noprompt
    ? { migrateconfirm: 'y' }
    : await logPrompt(`Capacitor 9 sets a deployment target of iOS ${iOSVersion} and Android 17 (SDK 37). \n`, {
        type: 'text',
        name: 'migrateconfirm',
        message: `Are you sure you want to migrate? (Y/n)`,
        initial: 'y',
      });

  if (typeof migrateconfirm === 'string' && migrateconfirm.toLowerCase() === 'y') {
    try {
      const { depInstallConfirm } = noprompt
        ? { depInstallConfirm: 'y' }
        : await logPrompt(
            `Would you like the migrator to run npm, yarn, pnpm, or bun install to install the latest versions of capacitor packages? (Those using other package managers should answer N)`,
            {
              type: 'text',
              name: 'depInstallConfirm',
              message: `Run Dependency Install? (Y/n)`,
              initial: 'y',
            },
          );

      const runNpmInstall = typeof depInstallConfirm === 'string' && depInstallConfirm.toLowerCase() === 'y';

      let installerType = 'npm';
      if (runNpmInstall) {
        const { manager } = packagemanager
          ? { manager: packagemanager }
          : await logPrompt('What dependency manager do you use?', {
              type: 'select',
              name: 'manager',
              message: `Dependency Management Tool`,
              choices: [
                { title: 'NPM', value: 'npm' },
                { title: 'Yarn', value: 'yarn' },
                { title: 'PNPM', value: 'pnpm' },
                { title: 'Bun', value: 'bun' },
              ],
              initial: 0,
            });
        installerType = manager;
      }

      try {
        await runTask(`Installing Latest Modules using ${installerType}.`, () => {
          return installLatestLibs(installerType, runNpmInstall, config);
        });
      } catch {
        logger.error(
          `${installerType} install failed. Try deleting node_modules folder and running ${c.input(
            `${installerType} install --force`,
          )} manually.`,
        );
        installFailed = true;
      }

      if (runNpmInstall && !installFailed) {
        const blocked = await getBlockedInstallScripts(config.app.rootDir, installerType);
        if (blocked.length > 0) {
          logBlockedInstallScripts(blocked);
          scriptsBlocked = hasBlockedCapacitorScripts(blocked);
        }
      }

      // Update iOS Projects
      if (allDependencies['@capacitor/ios'] && existsSync(config.ios.platformDirAbs)) {
        const currentiOSVersion = getMajoriOSVersion(config);
        if (parseInt(currentiOSVersion) < parseInt(iOSVersion)) {
          // ios template changes
          await runTask(`Migrating deployment target to ${iOSVersion}.0.`, () => {
            return updateFile(
              config,
              join(config.ios.nativeXcodeProjDirAbs, 'project.pbxproj'),
              'IPHONEOS_DEPLOYMENT_TARGET = ',
              ';',
              `${iOSVersion}.0`,
            );
          });

          if ((await config.ios.packageManager) !== 'SPM') {
            // Update Podfile
            await runTask(`Migrating Podfile to ${iOSVersion}.0.`, () => {
              return updateFile(
                config,
                join(config.ios.nativeProjectDirAbs, 'Podfile'),
                `platform :ios, '`,
                `'`,
                `${iOSVersion}.0`,
              );
            });
          }
        } else {
          logger.warn('Skipped updating deployment target');
        }

        await runTask(`Migrating AppDelegate.swift`, () => {
          return updateAppDelegate(join(config.ios.nativeTargetDirAbs, 'AppDelegate.swift'));
        });

        await runTask(`Removing debug.xcconfig.`, () => {
          return removeDebugXcconfig(config);
        });

        await runTask(`Migrating to recommended project settings`, () => {
          return migrateToModernProject(config);
        });

        await migrateToSwiftUI(config);

        if ((await config.ios.packageManager) === 'SPM') {
          await runTask('Ensuring Package.resolved is in CapApp-SPM/.gitignore.', () => {
            return ensureSPMGitignoreEntry(config);
          });
        }
      }

      if (!installFailed) {
        await runTask(`Running cap sync.`, () => {
          return runCommand('npx', ['cap', 'sync']);
        });
      } else {
        logger.warn('Skipped Running cap sync.');
      }

      if (allDependencies['@capacitor/android'] && existsSync(config.android.platformDirAbs)) {
        // AndroidManifest.xml add "density"
        await runTask(`Migrating AndroidManifest.xml by adding density to Activity configChanges.`, () => {
          return updateAndroidManifest(join(config.android.srcMainDirAbs, 'AndroidManifest.xml'));
        });

        await runTask(`Migrating the main Activity to enable edge-to-edge.`, () => {
          return migrateToEdgeToEdge(config);
        });

        const gradleWrapperPath = join(config.android.platformDirAbs, 'gradle', 'wrapper', 'gradle-wrapper.properties');

        const gradleWrapperVersion = getGradleWrapperVersion(gradleWrapperPath);

        const outdatedGradle = gte(gradleVersion, gradleWrapperVersion);

        if (outdatedGradle) {
          await runTask(`Updating gradle-wrapper.properties`, () => {
            return updateFile(
              config,
              gradleWrapperPath,
              'services.gradle.org/distributions/gradle-',
              '.zip',
              `${gradleVersion}-all`,
            );
          });
        }

        await runTask(`Migrating app build.gradle file.`, () => {
          return updateAppBuildGradle(join(config.android.appDirAbs, 'build.gradle'));
        });

        // settings.gradle
        await runTask(`Migrating settings.gradle file.`, () => {
          return (async (): Promise<void> => {
            const settingsPath = join(config.android.platformDirAbs, 'settings.gradle');
            let txt = readFile(settingsPath);
            if (!txt) {
              return;
            }
            txt = txt.replace(`include ':capacitor-cordova-android-plugins'\n`, '');
            txt = txt.replace(
              `project(':capacitor-cordova-android-plugins').projectDir = new File('./capacitor-cordova-android-plugins/')\n`,
              '',
            );
            writeFileSync(settingsPath, txt, { encoding: 'utf-8' });
          })();
        });

        // gradle.properties
        await runTask(`Migrating gradle.properties file.`, () => {
          return updateGradleProperties(join(config.android.platformDirAbs, 'gradle.properties'));
        });

        // Gradle 9 removed jcenter(), so it has to go before the wrapper upgrade below or the
        // wrapper task itself fails at the configuration phase once it runs on Gradle 9
        await runTask(`Removing jcenter() from gradle files.`, () => {
          return removeJCenter(config);
        });

        // The wrapper task below already runs on the new Gradle, which can't load AGP 8, so AGP goes first
        await runTask(`Migrating root build.gradle file.`, () => {
          return updateBuildGradle(join(config.android.platformDirAbs, 'build.gradle'), variablesAndClasspaths);
        });

        if (!installFailed && outdatedGradle) {
          try {
            await runTask(`Upgrading gradle wrapper`, () => {
              return updateGradleWrapperFiles(config.android.platformDirAbs);
            });
            // Run twice as first time it only updates the wrapper properties file
            await runTask(`Upgrading gradle wrapper files`, () => {
              return updateGradleWrapperFiles(config.android.platformDirAbs);
            });
          } catch (e: any) {
            if (e.includes('EACCES')) {
              logger.error(
                `gradlew file does not have executable permissions. This can happen if the Android platform was added on a Windows machine. Please run ${c.input(
                  `chmod +x ./${config.android.platformDir}/gradlew`,
                )} and ${c.input(
                  `cd ${config.android.platformDir} && ./gradlew wrapper --distribution-type all --gradle-version ${gradleVersion} --warning-mode all`,
                )} to update the files manually`,
              );
            } else {
              logger.error(`gradle wrapper files were not updated\n${e}`);
            }
          }
        } else {
          logger.warn('Skipped upgrading gradle wrapper files');
        }

        // Variables gradle
        await runTask(`Migrating variables.gradle file.`, () => {
          return (async (): Promise<void> => {
            const variablesPath = join(config.android.platformDirAbs, 'variables.gradle');
            let txt = readFile(variablesPath);
            if (!txt) {
              return;
            }
            txt = txt.replace(/= {2}'/g, `= '`);
            if (txt.includes('androidxCoreKTXVersion')) {
              logger.warn(`androidxCoreKTXVersion might not be needed anymore, check your plugins`);
            }
            writeFileSync(variablesPath, txt, { encoding: 'utf-8' });
            for (const variable of Object.keys(variablesAndClasspaths.variables)) {
              let replaceStart = `${variable} = '`;
              let replaceEnd = `'\n`;
              if (typeof variablesAndClasspaths.variables[variable] === 'number') {
                replaceStart = `${variable} = `;
                replaceEnd = `\n`;
              }

              if (txt.includes(replaceStart)) {
                const first = txt.indexOf(replaceStart) + replaceStart.length;
                const value = txt.substring(first, txt.indexOf(replaceEnd, first));
                if (
                  (typeof variablesAndClasspaths.variables[variable] === 'number' &&
                    value <= variablesAndClasspaths.variables[variable]) ||
                  (typeof variablesAndClasspaths.variables[variable] === 'string' &&
                    lt(value, variablesAndClasspaths.variables[variable]))
                ) {
                  await updateFile(
                    config,
                    variablesPath,
                    replaceStart,
                    replaceEnd,
                    variablesAndClasspaths.variables[variable].toString(),
                    true,
                  );
                }
              } else {
                let file = readFile(variablesPath);
                if (file) {
                  file = file.replace(
                    '}',
                    `    ${replaceStart}${variablesAndClasspaths.variables[variable].toString()}${replaceEnd}}`,
                  );
                  writeFileSync(variablesPath, file);
                }
              }
            }
            const pluginVariables: { [key: string]: string } = {
              firebaseMessagingVersion: '25.0.1',
              playServicesLocationVersion: '21.4.0',
              androidxBrowserVersion: '1.10.0',
              androidxCoreKTXVersion: '1.19.1',
              androidxMaterialVersion: '1.14.0',
              androidxExifInterfaceVersion: '1.4.2',
              googleMapsPlayServicesVersion: '20.1.0',
              googleMapsUtilsVersion: '5.0.0',
              googleMapsKtxVersion: '6.0.1',
              googleMapsUtilsKtxVersion: '6.0.1',
              kotlinxCoroutinesVersion: '1.11.0',
              coreSplashScreenVersion: '1.2.0',
            };
            for (const variable of Object.keys(pluginVariables)) {
              await updateFile(config, variablesPath, `${variable} = '`, `'`, pluginVariables[variable], true);
            }
          })();
        });

        rimraf.sync(join(config.android.appDirAbs, 'build'));
      }

      // Write all breaking changes
      await runTask(`Writing breaking changes.`, () => {
        return writeBreakingChanges();
      });

      if (!installFailed && !scriptsBlocked) {
        logSuccess(`Migration to Capacitor ${coreVersion} is complete. Run and test your app!`);
      } else if (scriptsBlocked) {
        logger.warn(
          `Migration to Capacitor ${coreVersion} is incomplete because npm blocked install scripts. Approve them as described above, then run ${c.input(
            'npx cap sync',
          )}.`,
        );
      } else {
        logger.warn(
          `Migration to Capacitor ${coreVersion} is incomplete. Check the log messages for more information.`,
        );
      }
    } catch (err) {
      fatal(`Failed to migrate: ${err}`);
    }
  } else {
    fatal(`User canceled migration.`);
  }
}

async function checkCapacitorMajorVersion(config: Config): Promise<number> {
  const capacitorVersion = await getCoreVersion(config);
  const versionArray = capacitorVersion.match(/([0-9]+)\.([0-9]+)\.([0-9]+)/) ?? [];
  const majorVersion = parseInt(versionArray[1]);
  return majorVersion;
}

async function installLatestLibs(dependencyManager: string, runInstall: boolean, config: Config) {
  const pkgJsonPath = join(config.app.rootDir, 'package.json');
  const pkgJsonFile = readFile(pkgJsonPath);
  if (!pkgJsonFile) {
    return;
  }
  const allPlugins = plugins.concat(Object.keys(versionedPlugins));
  const pkgJson: any = JSON.parse(pkgJsonFile);
  for (const devDepKey of Object.keys(pkgJson['devDependencies'] || {})) {
    if (libs.includes(devDepKey)) {
      pkgJson['devDependencies'][devDepKey] = coreNPMVersion;
    } else if (
      allPlugins.includes(devDepKey) &&
      !(
        pkgJson['devDependencies'][devDepKey].startsWith('file:') ||
        pkgJson['devDependencies'][devDepKey].startsWith('workspace:')
      )
    ) {
      pkgJson['devDependencies'][devDepKey] = versionedPlugins[devDepKey] ? versionedPlugins[devDepKey] : pluginVersion;
    }
  }
  for (const depKey of Object.keys(pkgJson['dependencies'] || {})) {
    if (libs.includes(depKey)) {
      pkgJson['dependencies'][depKey] = coreNPMVersion;
    } else if (
      allPlugins.includes(depKey) &&
      !(pkgJson['dependencies'][depKey].startsWith('file:') || pkgJson['dependencies'][depKey].startsWith('workspace:'))
    ) {
      pkgJson['dependencies'][depKey] = versionedPlugins[depKey] ? versionedPlugins[depKey] : pluginVersion;
    }
  }

  writeFileSync(pkgJsonPath, JSON.stringify(pkgJson, null, 2), {
    encoding: 'utf-8',
  });

  if (runInstall) {
    rimraf.sync(join(config.app.rootDir, 'node_modules/@capacitor/!(cli)'));
    await runCommand(dependencyManager, ['install']);
    if (dependencyManager == 'yarn') {
      await runCommand(dependencyManager, ['upgrade']);
    } else {
      await runCommand(dependencyManager, ['update']);
    }
  } else {
    logger.info(`Please run an install command with your package manager of choice. (ex: yarn install)`);
  }
}

async function writeBreakingChanges() {
  const breaking = [
    '@capacitor/action-sheet',
    '@capacitor/barcode-scanner',
    '@capacitor/browser',
    '@capacitor/camera',
    '@capacitor/geolocation',
    '@capacitor/google-maps',
    '@capacitor/inappbrowser',
    '@capacitor/push-notifications',
    '@capacitor/splash-screen',
  ];
  const broken = [];
  for (const lib of breaking) {
    if (allDependencies[lib]) {
      broken.push(lib);
    }
  }
  if (broken.length > 0) {
    logger.info(
      `IMPORTANT: Review https://capacitorjs.com/docs/next/updating/9-0#plugins for breaking changes in these plugins that you use: ${broken.join(
        ', ',
      )}.`,
    );
  }
  if (allDependencies['@capacitor/android']) {
    logger.info(
      `IMPORTANT: The SystemBars 'insetsHandling' option now defaults to 'native' instead of 'css'. ` +
        `If your app reads the '--safe-area-inset-*' CSS variables that Capacitor injected, ` +
        `set 'plugins.SystemBars.insetsHandling' to 'css' in your Capacitor configuration file.`,
    );
  }
  if (allDependencies['@capacitor/ios']) {
    logger.info(
      'IMPORTANT: Capacitor 9.0 boots iOS apps from a SwiftUI App struct with UIScene. ' +
        'See https://capacitorjs.com/docs/next/updating/9-0 for the full migration guide.',
    );
  }
}

async function getAndroidVariablesAndClasspaths(config: Config) {
  const tempAndroidTemplateFolder = join(config.cli.assetsDirAbs, 'tempAndroidTemplate');
  await extractTemplate(config.cli.assets.android.platformTemplateArchiveAbs, tempAndroidTemplateFolder);
  const variablesGradleFile = readFile(join(tempAndroidTemplateFolder, 'variables.gradle'));
  const buildGradleFile = readFile(join(tempAndroidTemplateFolder, 'build.gradle'));
  if (!variablesGradleFile || !buildGradleFile) {
    return;
  }
  deleteFolderRecursive(tempAndroidTemplateFolder);

  const firstIndxOfCATBGV = buildGradleFile.indexOf(`classpath 'com.android.tools.build:gradle:`) + 42;
  const firstIndxOfCGGGS = buildGradleFile.indexOf(`com.google.gms:google-services:`) + 31;
  const comAndroidToolsBuildGradleVersion =
    '' + buildGradleFile.substring(firstIndxOfCATBGV, buildGradleFile.indexOf("'", firstIndxOfCATBGV));
  const comGoogleGmsGoogleServices =
    '' + buildGradleFile.substring(firstIndxOfCGGGS, buildGradleFile.indexOf("'", firstIndxOfCGGGS));

  const variablesGradleAsJSON = JSON.parse(
    variablesGradleFile
      .replace('ext ', '')
      .replace(/=/g, ':')
      .replace(/\n/g, ',')
      .replace(/,([^:]+):/g, function (_k, p1) {
        return `,"${p1}":`;
      })
      .replace('{,', '{')
      .replace(',}', '}')
      .replace(/\s/g, '')
      .replace(/'/g, '"'),
  );

  return {
    variables: variablesGradleAsJSON,
    'com.android.tools.build:gradle': comAndroidToolsBuildGradleVersion,
    'com.google.gms:google-services': comGoogleGmsGoogleServices,
  };
}

function readFile(filename: string): string | undefined {
  try {
    if (!existsSync(filename)) {
      logger.error(`Unable to find ${filename}. Try updating it manually`);
      return;
    }
    return readFileSync(filename, 'utf-8');
  } catch (err) {
    logger.error(`Unable to read ${filename}. Verify it is not already open. ${err}`);
  }
}

function getGradleWrapperVersion(filename: string): string {
  const txt = readFile(filename);
  if (!txt) {
    return '0.0.0';
  }
  const version = txt.substring(txt.indexOf('gradle-') + 7, txt.indexOf('.zip', txt.indexOf('gradle-')));
  const semverVersion = coerce(version)?.version;
  return semverVersion ? semverVersion : '0.0.0';
}

async function updateGradleWrapperFiles(platformDir: string) {
  await runCommand(
    `./gradlew`,
    ['wrapper', '--distribution-type', 'all', '--gradle-version', gradleVersion, '--warning-mode', 'all'],
    {
      cwd: platformDir,
    },
  );
}

async function updateBuildGradle(
  filename: string,
  variablesAndClasspaths: {
    variables: any;
    'com.android.tools.build:gradle': string;
    'com.google.gms:google-services': string;
  },
) {
  const txt = readFile(filename);
  if (!txt) {
    return;
  }
  const neededDeps: { [key: string]: string } = {
    'com.android.tools.build:gradle': variablesAndClasspaths['com.android.tools.build:gradle'],
    'com.google.gms:google-services': variablesAndClasspaths['com.google.gms:google-services'],
  };
  let replaced = txt;

  for (const dep of Object.keys(neededDeps)) {
    if (replaced.includes(`classpath '${dep}`)) {
      const firstIndex = replaced.indexOf(dep) + dep.length + 1;
      const existingVersion = '' + replaced.substring(firstIndex, replaced.indexOf("'", firstIndex));
      if (gte(neededDeps[dep], existingVersion)) {
        replaced = setAllStringIn(replaced, `classpath '${dep}:`, `'`, neededDeps[dep]);
        logger.info(`Set ${dep} = ${neededDeps[dep]}.`);
      }
    }
  }

  writeFileSync(filename, replaced, 'utf-8');
}

async function updateAppBuildGradle(filename: string): Promise<void> {
  const txt = readFile(filename);
  if (!txt) {
    return;
  }
  let replaced = txt;

  replaced = replaced.replace(`proguard-android.txt`, `proguard-android-optimize.txt`);
  const releaseMinify = /(\brelease\s*\{[^}]*?minifyEnabled\s+)(true|false)/;
  if (releaseMinify.test(replaced)) {
    replaced = replaced.replace(releaseMinify, '$1true');
    // Set shrinkResources explicitly. Without it, AGP 9 lint reports NotShrinkingResources
    // with a bad location that crashes the SARIF report (ionic-team/capacitor#8806).
    const minifyLine = /\brelease\s*\{[^}]*?\n([ \t]*)minifyEnabled true[^\n]*/.exec(replaced);
    if (minifyLine) {
      const open = replaced.indexOf('{', minifyLine.index);
      let close = open;
      for (let depth = 0; close < replaced.length; close++) {
        if (replaced[close] === '{') {
          depth++;
        } else if (replaced[close] === '}' && --depth === 0) {
          break;
        }
      }
      if (!/\bshrinkResources\b/.test(replaced.slice(open, close))) {
        const at = minifyLine.index + minifyLine[0].length;
        replaced = `${replaced.slice(0, at)}\n${minifyLine[1]}shrinkResources false${replaced.slice(at)}`;
      }
    }
  } else {
    logger.warn(`Unable to set minifyEnabled true in the release block of ${filename}. Set it manually to turn on R8.`);
  }
  replaced = replaced.replace('        targetSdkVersion rootProject.ext.targetSdkVersion\n', '');
  replaced = replaced.replace(`    implementation project(':capacitor-cordova-android-plugins')\n`, '');
  replaced = replaced.replace(
    `repositories {
    flatDir{
        dirs '../capacitor-cordova-android-plugins/src/main/libs', 'libs'
    }
}

`,
    '',
  );

  if (!replaced.includes('def androidxAppCompatVersion = rootProject.ext.androidxAppCompatVersion')) {
    replaced = replaced.replace(
      `apply plugin: 'com.android.application'\n\n`,
      `apply plugin: 'com.android.application'

def androidxAppCompatVersion = rootProject.ext.androidxAppCompatVersion
def androidxCoordinatorLayoutVersion = rootProject.ext.androidxCoordinatorLayoutVersion
def coreSplashScreenVersion = rootProject.ext.coreSplashScreenVersion
def junitVersion = rootProject.ext.junitVersion
def androidxJunitVersion = rootProject.ext.androidxJunitVersion
def androidxEspressoCoreVersion = rootProject.ext.androidxEspressoCoreVersion

`,
    );
  }

  writeFileSync(filename, replaced, 'utf-8');
}

async function updateGradleProperties(filename: string): Promise<void> {
  const txt = readFile(filename);
  if (!txt) {
    return;
  }

  const replaced = removeAGPMigrationProperties(txt);
  if (replaced !== txt) {
    writeFileSync(filename, replaced, 'utf-8');
  }
}

function removeAGPMigrationProperties(txt: string): string {
  return txt
    .split('\n')
    .filter((line) => {
      const property = line.split('=')[0].trim();
      if (!agpMigrationAssistantProperties.includes(property)) {
        return true;
      }
      logger.info(`Removed ${property} from gradle.properties.`);
      return false;
    })
    .join('\n');
}

async function removeJCenter(config: Config): Promise<void> {
  // jcenter() has only ever been in the root build.gradle of our templates, never in app/build.gradle
  const filename = join(config.android.platformDirAbs, 'build.gradle');
  const txt = readFile(filename);
  if (!txt) {
    return;
  }

  const replaced = removeJCenterFromGradleFile(txt);
  if (replaced !== txt) {
    writeFileSync(filename, replaced, 'utf-8');
  }
}

// mavenCentral() is not added back: it has been in the template since Capacitor 4 and the
// 3 to 4 migrator always added it, so every app is assumed to declare it already
function removeJCenterFromGradleFile(txt: string): string {
  return txt
    .split('\n')
    .filter((line) => {
      if (!jcenterLine.test(line.trim())) {
        return true;
      }
      logger.info(`Removed jcenter().`);
      return false;
    })
    .join('\n');
}

async function updateFile(
  config: Config,
  filename: string,
  textStart: string,
  textEnd: string,
  replacement?: string,
  skipIfNotFound?: boolean,
): Promise<boolean> {
  if (config === null) {
    return false;
  }
  const path = filename;
  let txt = readFile(path);
  if (!txt) {
    return false;
  }
  if (txt.includes(textStart)) {
    if (replacement) {
      txt = setAllStringIn(txt, textStart, textEnd, replacement);
      writeFileSync(path, txt, { encoding: 'utf-8' });
    } else {
      // Replacing in code so we need to count the number of brackets to find the end of the function in swift
      const lines = txt.split('\n');
      let replaced = '';
      let keep = true;
      let brackets = 0;
      for (const line of lines) {
        if (line.includes(textStart)) {
          keep = false;
        }
        if (!keep) {
          brackets += (line.match(/{/g) || []).length;
          brackets -= (line.match(/}/g) || []).length;
          if (brackets == 0) {
            keep = true;
          }
        } else {
          replaced += line + '\n';
        }
      }
      writeFileSync(path, replaced, { encoding: 'utf-8' });
    }
    return true;
  } else if (!skipIfNotFound) {
    logger.error(`Unable to find "${textStart}" in ${filename}. Try updating it manually`);
  }

  return false;
}

export function setAllStringIn(data: string, start: string, end: string, replacement: string): string {
  let position = 0;
  let result = data;
  let replaced = true;
  while (replaced) {
    const foundIdx = result.indexOf(start, position);
    if (foundIdx == -1) {
      replaced = false;
    } else {
      const idx = foundIdx + start.length;
      position = idx + replacement.length;
      result = result.substring(0, idx) + replacement + result.substring(result.indexOf(end, idx));
    }
  }
  return result;
}

async function updateAndroidManifest(filename: string) {
  const txt = readFile(filename);
  if (!txt) {
    return;
  }

  if (txt.includes('|density') || txt.includes('density|')) {
    return; // Probably already updated
  }
  // Since navigation was an optional change in Capacitor 7, attempting to add density and/or navigation
  const replaced = txt
    .replace(
      'android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation"',
      'android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density"',
    )
    .replace(
      'android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"',
      'android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation|density"',
    );

  if (!replaced.includes('|density')) {
    logger.error(`Unable to add 'density' to 'android:configChanges' in ${filename}. Try adding it manually`);
  } else {
    writeFileSync(filename, replaced, 'utf-8');
  }
}

async function updateAppDelegate(filename: string) {
  const txt = readFile(filename);
  if (!txt) {
    return;
  }

  if (txt.includes('@main')) {
    return; // Probably already updated
  }
  const replaced = txt.replace('@UIApplicationMain', '@main');
  if (!replaced.includes('@main')) {
    logger.error(`Unable to replace @UIApplicationMain to @main in ${filename}. Try replacing it manually`);
  } else {
    writeFileSync(filename, replaced, 'utf-8');
  }
}

export const __testables = {
  agpMigrationAssistantProperties,
  removeAGPMigrationProperties,
  removeJCenter,
  removeJCenterFromGradleFile,
  updateAppBuildGradle,
  updateGradleProperties,
};

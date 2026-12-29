import { existsSync, realpathSync } from 'fs';
import { readFileSync } from 'fs-extra';
import { dirname, resolve, sep } from 'path';
import type typescript from 'typescript';
import { pathToFileURL } from 'url';

interface NodeModuleWithCompile extends NodeJS.Module {
  _compile?(code: string, filename: string): any;
}

/**
 * TypeScript 7 dropped the classic compiler API (transpileModule, ModuleKind, etc.) from its
 * default export -- `require('typescript')` now only exposes `version`/`versionMajorMinor`.
 * Detect that case so we can fall back to a loading strategy that doesn't depend on it.
 *
 * @see https://github.com/ionic-team/capacitor/issues/8531
 */
function hasClassicCompilerAPI(ts: typeof typescript): boolean {
  return typeof ts.transpileModule === 'function';
}

/**
 * A plain `import()` here gets downleveled to a `require()` call by tsc when compiling to
 * CommonJS (our build target), which defeats the purpose -- we specifically need the real ESM
 * loader so Node's native TypeScript stripping kicks in. Constructing the import from a string
 * keeps tsc from touching it.
 */
const dynamicImport: (specifier: string) => Promise<any> = new Function('specifier', 'return import(specifier)') as any;

/**
 * @see https://github.com/ionic-team/stencil/blob/HEAD/src/compiler/sys/node-require.ts
 */
export const requireTS = async (ts: typeof typescript, p: string): Promise<unknown> => {
  const id = resolve(p);

  if (!hasClassicCompilerAPI(ts)) {
    // Node has its own built-in TypeScript syntax stripping (stable since Node 23.6, and
    // available behind --experimental-strip-types since Node 22.6), so we can load the file
    // directly via the native ESM loader instead of transpiling it ourselves.
    try {
      return await dynamicImport(pathToFileURL(id).href);
    } catch (e: any) {
      if (e?.code === 'ERR_UNKNOWN_FILE_EXTENSION') {
        throw new Error(
          `Your installed version of TypeScript (${ts.version}) no longer provides the compiler API Capacitor previously used to load .ts config files, ` +
            `and your Node.js runtime (${process.version}) doesn't support loading them natively either.\n` +
            'Upgrade to Node.js 22.6+ (running with --experimental-strip-types), or Node.js 23.6+, to continue using capacitor.config.ts.',
          { cause: e },
        );
      }
      throw e;
    }
  }

  delete require.cache[id];

  require.extensions['.ts'] = (module: NodeModuleWithCompile, fileName: string) => {
    let sourceText = readFileSync(fileName, 'utf8');

    if (fileName.endsWith('.ts')) {
      const tsResults = ts.transpileModule(sourceText, {
        fileName,
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          moduleResolution: ts.ModuleResolutionKind.NodeJs,
          esModuleInterop: true,
          strict: true,
          target: ts.ScriptTarget.ES2017,
        },
        reportDiagnostics: true,
      });
      sourceText = tsResults.outputText;
    } else {
      // quick hack to turn a modern es module
      // into and old school commonjs module
      sourceText = sourceText.replace(/export\s+\w+\s+(\w+)/gm, 'exports.$1');
    }

    module._compile?.(sourceText, fileName);
  };

  try {
    return require(id); // eslint-disable-line @typescript-eslint/no-require-imports
  } catch (e) {
    if (isESMOnlyError(e)) {
      return importModule(id);
    }
    throw e;
  } finally {
    delete require.extensions['.ts'];
  }
};

/**
 * require() fails on ES modules that use top-level await. Transpiling `import.meta` to CommonJS
 * makes Node run the output as an ES module, where `exports` doesn't exist. Both fail before the
 * file's own code runs, so it's safe to load it again with import().
 */
export function isESMOnlyError(e: any): boolean {
  return e?.code === 'ERR_REQUIRE_ASYNC_MODULE' || e?.message === 'exports is not defined in ES module scope';
}

// The query makes Node load the file fresh instead of reusing the require() that just failed.
export const importModule = (p: string): Promise<any> => dynamicImport(`${pathToFileURL(resolve(p)).href}?esm`);

export function resolveNode(root: string, ...pathSegments: string[]): string | null {
  try {
    return require.resolve(pathSegments.join('/'), { paths: [root] });
  } catch {
    const path = [root, 'node_modules', ...pathSegments].join('/');
    if (existsSync(path)) {
      return path;
    }
    return null;
  }
}

/**
 * Resolves the directory of an installed package, as it should be written into the native projects.
 *
 * pnpm and other package managers keep packages in a store, and Node resolves to that location. It
 * changes with the package version, and can be outside the app when the store is shared, so the
 * `node_modules` entry is used instead. A package linked from its own checkout, such as a plugin
 * installed with `file:..` in its example app, is still used in place.
 */
export function resolvePackageDirectory(root: string, name: string): string | null {
  const packageJsonPath = resolveNode(root, name, 'package.json');
  if (!packageJsonPath) {
    return null;
  }

  const resolved = dirname(packageJsonPath);
  return resolved.split(sep).includes('node_modules') ? nodeModulesEntry(resolved, root, name) : resolved;
}

/**
 * Trades the resolved location for the `node_modules` entry that leads to it, when there is one.
 *
 * Node resolves symlinks away, so a linked or `file:`-installed package resolves to wherever it
 * actually lives — an absolute path outside the app, which the native projects are committed with.
 * The entry inside the project stays valid on every machine.
 */
export function nodeModulesEntry(resolved: string, rootDir: string, name: string): string {
  const real = realPath(resolved);
  if (!real) {
    return resolved;
  }

  for (let dir = resolve(rootDir); ; dir = dirname(dir)) {
    const candidate = resolve(dir, 'node_modules', name);
    if (realPath(candidate) === real) {
      return candidate;
    }
    if (dirname(dir) === dir) {
      return resolved;
    }
  }
}

function realPath(path: string): string | undefined {
  try {
    return realpathSync(path);
  } catch {
    return undefined;
  }
}

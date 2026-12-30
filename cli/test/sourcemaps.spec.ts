import { mkdirp, pathExists, readFile, remove, writeFile } from 'fs-extra';
import { join } from 'path';

import type { Config } from '../src/definitions';
import { inlineSourceMaps } from '../src/tasks/sourcemaps';

import { mktmp } from './util';

const MAP = '{"version":3,"sources":["app.ts"],"mappings":"AAAA"}';
const INLINED = `sourceMappingURL=data:application/json;charset=utf-8;base64,${Buffer.from(MAP).toString('base64')}`;

describe('inlineSourceMaps', () => {
  let tmp: Awaited<ReturnType<typeof mktmp>>;
  let webDir: string;
  let config: Config;

  beforeEach(async () => {
    tmp = await mktmp();
    webDir = join(tmp.path, 'public');
    await mkdirp(webDir);
    config = {
      ios: { name: 'ios' },
      android: { name: 'android', webDirAbs: Promise.resolve(webDir) },
    } as unknown as Config;
  });

  afterEach(() => remove(tmp.path));

  it.each(['app.js.map', './app.js.map'])('inlines a map referenced as %s', async (reference) => {
    await writeFile(join(webDir, 'app.js'), `console.log(1);\n//# sourceMappingURL=${reference}\n`);
    await writeFile(join(webDir, 'app.js.map'), MAP);

    await inlineSourceMaps(config, 'android');

    expect(await readFile(join(webDir, 'app.js'), 'utf8')).toBe(`console.log(1);\n//# ${INLINED}\n`);
    expect(await pathExists(join(webDir, 'app.js.map'))).toBe(false);
  });

  it('keeps a map the file does not reference', async () => {
    await writeFile(join(webDir, 'app.js'), 'console.log(1);\n');
    await writeFile(join(webDir, 'app.js.map'), MAP);

    await inlineSourceMaps(config, 'android');

    expect(await readFile(join(webDir, 'app.js'), 'utf8')).toBe('console.log(1);\n');
    expect(await pathExists(join(webDir, 'app.js.map'))).toBe(true);
  });
});

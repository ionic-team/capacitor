import { mkdirp } from 'fs-extra';
import { join } from 'path';

import type { Config } from '../src/definitions';
import { FatalException } from '../src/errors';
import { generatePackageFile } from '../src/util/spm';

import { mktmp } from './util';

describe('generatePackageFile', () => {
  it('fails instead of continuing when Package.swift cannot be generated', async () => {
    const tmp = await mktmp();
    try {
      const nativeProjectDirAbs = join(tmp.path, 'ios', 'App');
      await mkdirp(join(nativeProjectDirAbs, 'CapApp-SPM'));
      // no App.xcodeproj/project.pbxproj, so reading the deployment target throws
      const config = {
        ios: {
          nativeProjectDirAbs,
          nativeXcodeProjDirAbs: join(nativeProjectDirAbs, 'App.xcodeproj'),
        },
        app: { rootDir: tmp.path },
      } as unknown as Config;

      await expect(generatePackageFile(config, [])).rejects.toBeInstanceOf(FatalException);
    } finally {
      tmp.cleanupCallback(null, tmp.path, () => undefined);
    }
  });
});

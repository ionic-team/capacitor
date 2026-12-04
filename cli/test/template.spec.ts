import { readFileSync } from 'fs';
import { mkdirp, mkdtemp, readFile, remove, writeFile } from 'fs-extra';
import { tmpdir } from 'os';
import { join } from 'path';
import semver from 'semver';
import { create } from 'tar';

import { extractTemplate } from '../src/util/template';

describe('extractTemplate', () => {
  it('uses a tar version with GHSA-7c32-79xj-j3jp patched', () => {
    const packageJson = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf-8'));
    const minimumVersion = semver.minVersion(packageJson.dependencies.tar);

    if (minimumVersion === null) {
      throw new Error('Unable to parse the tar dependency range');
    }
    expect(semver.gte(minimumVersion, '8.0.2')).toBe(true);
  });

  it('extracts a tarball', async () => {
    const tmpDir = await mkdtemp(join(tmpdir(), 'cap-template-'));
    const sourceDir = join(tmpDir, 'source');
    const archive = join(tmpDir, 'template.tar.gz');
    const outputDir = join(tmpDir, 'output');

    try {
      await mkdirp(sourceDir);
      await writeFile(join(sourceDir, 'template-file.txt'), 'template contents');
      await create({ gzip: true, file: archive, cwd: sourceDir }, ['template-file.txt']);

      await extractTemplate(archive, outputDir);

      await expect(readFile(join(outputDir, 'template-file.txt'), 'utf-8')).resolves.toBe('template contents');
    } finally {
      await remove(tmpDir);
    }
  });
});

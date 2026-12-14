import { readdirSync, existsSync, readFileSync, writeFileSync, unlinkSync, lstatSync } from 'fs-extra';
import { join, extname } from 'path';

import type { Config } from '../definitions';
import { logger } from '../log';

function walkDirectory(dirPath: string) {
  const files = readdirSync(dirPath);
  files.forEach((file) => {
    const targetFile = join(dirPath, file);
    if (existsSync(targetFile) && lstatSync(targetFile).isDirectory()) {
      walkDirectory(targetFile);
    } else {
      const mapFile = join(dirPath, `${file}.map`);
      if ((extname(file) === '.js' || extname(file) === '.css') && existsSync(mapFile)) {
        const bufFile = readFileSync(targetFile, 'utf8');
        // `app.js.map` and `./app.js.map` both point at the map next to the file
        const reference = [`sourceMappingURL=${file}.map`, `sourceMappingURL=./${file}.map`].find((ref) =>
          bufFile.includes(ref),
        );
        if (!reference) {
          // nothing to inline it into, so keep the map rather than lose it
          return;
        }
        const bufMap = readFileSync(mapFile).toString('base64');
        const result = bufFile.replace(
          reference,
          'sourceMappingURL=data:application/json;charset=utf-8;base64,' + bufMap,
        );
        writeFileSync(targetFile, result);
        unlinkSync(mapFile);
      }
    }
  });
}

export async function inlineSourceMaps(config: Config, platformName: string): Promise<void> {
  let buildDir = '';

  if (platformName == config.ios.name) {
    buildDir = await config.ios.webDirAbs;
  }

  if (platformName == config.android.name) {
    buildDir = await config.android.webDirAbs;
  }

  if (buildDir) {
    logger.info('Inlining sourcemaps');
    walkDirectory(buildDir);
  }
}

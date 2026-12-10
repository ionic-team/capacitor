import { remove, writeFile } from 'fs-extra';
import { join } from 'path';
import xml2js from 'xml2js';

import { logiOSPlist } from '../src/cordova';
import type { Config } from '../src/definitions';
import { logger } from '../src/log';
import type { Plugin } from '../src/plugin';

import { mktmp } from './util';

const INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
  </dict>
</dict>
</plist>
`;

// A plugin.xml config-file whose dict holds a childless value (<true/>).
const PLUGIN_CONFIG_FILE = `
<config-file target="*-Info.plist" parent="NSAppTransportSecurity">
  <dict>
    <key>NSAllowsArbitraryLoads</key>
    <true/>
  </dict>
</config-file>
`;

describe('logiOSPlist', () => {
  it('does not throw or warn when the existing Info.plist already has a childless value', async () => {
    const tmp = await mktmp();
    await writeFile(join(tmp.path, 'Info.plist'), INFO_PLIST);
    const config = { ios: { nativeTargetDirAbs: tmp.path }, app: { extConfig: {} } } as unknown as Config;
    const configElement = (await xml2js.parseStringPromise(PLUGIN_CONFIG_FILE))['config-file'];
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);

    await expect(logiOSPlist(configElement, config, { id: 'test-plugin' } as Plugin)).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();

    warn.mockRestore();
    await remove(tmp.path);
  });
});

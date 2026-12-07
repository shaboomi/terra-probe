// Run the stock 100x screenshot checker using installed Chrome when its Chromium download is unavailable.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const home = process.env.USERPROFILE;
const require = createRequire(path.join(home, '.100x', 'resolve.js'));
const pw = require('playwright');
const launch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = options => launch({ ...options, channel: 'chrome' });
const cli = path.join(home, 'AppData/Roaming/npm/node_modules/100x-engineer-skill/bin/100x.mjs');
process.argv = [process.argv[0], cli, 'shots', ...process.argv.slice(2)];
await import(pathToFileURL(cli).href);

// Files the CLI needs that are built elsewhere in the repository: the runtime sent
// into the app, the iOS simulator dylib, and the agent skill. A published package
// carries copies in assets/ (written by scripts/pack-assets.ts before `npm pack`);
// a checkout of the repository uses the files where they are built.
import fs from 'node:fs';
import { pkgPath } from './paths.ts';

/** @param inPackage path under assets/
 * @param inRepo path from packages/cli
 */
function find(inPackage: string, inRepo: string) {
  const packaged = pkgPath(`assets/${inPackage}`);
  return fs.existsSync(packaged) ? packaged : pkgPath(inRepo);
}

export const INJECT = find('inject.js', '../runtime/dist/inject.js');
export const DYLIB = find('leaktrail-native.dylib', '../native-ios/dist/leaktrail-native.dylib');
export const SKILL = find('SKILL.md', '../../skills/leaktrail/SKILL.md');
/** How to get the dylib when it is missing (only a repository checkout can build it). */
export const DYLIB_HINT = pkgPath('../native-ios/build.sh');

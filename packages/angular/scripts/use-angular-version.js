#!/usr/bin/env node
/**
 * CI helper: swaps this workspace to another Angular major version so the SDK's specs and
 * library build can be checked against every Angular version in the peer range.
 *
 *   node scripts/use-angular-version.js 21
 *
 * Installs the latest release of that major for the Angular packages and their build tools,
 * plus the TypeScript and zone.js versions that release supports. Nothing is saved to
 * package.json or the lockfile. The local @transifex/native link (lerna bootstrap) is restored,
 * because `npm install` replaces it with the registry version.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const major = process.argv[2];
if (!/^\d+$/.test(major || '')) {
  console.error('Usage: node scripts/use-angular-version.js <angular major>');
  process.exit(1);
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const run = (args) => execFileSync(npm, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const view = (spec, field) => JSON.parse(run(['view', spec, field, '--json']) || 'null');

// Latest release of `name` within the given major.
function latest(name, range = `^${major}.0.0`) {
  const versions = view(`${name}@${range}`, 'version');
  return Array.isArray(versions) ? versions[versions.length - 1] : versions;
}

const angular = latest('@angular/core');
const devkit = latest('@angular-devkit/build-angular');
const corePeers = view(`@angular/core@${angular}`, 'peerDependencies') || {};
const compilerPeers = view(`@angular/compiler-cli@${angular}`, 'peerDependencies') || {};
const architect = view(`@angular-devkit/build-angular@${devkit}`, 'dependencies')['@angular-devkit/architect'];

const packages = [
  ...['animations', 'common', 'compiler', 'core', 'forms', 'platform-browser',
    'platform-browser-dynamic', 'router', 'compiler-cli'].map((p) => `@angular/${p}@${angular}`),
  `@angular/cli@${latest('@angular/cli')}`,
  `@angular-devkit/build-angular@${devkit}`,
  `@angular-devkit/architect@${architect}`,
  `ng-packagr@${latest('ng-packagr')}`,
  // npm picks the newest version that satisfies the range Angular declares.
  `typescript@${compilerPeers.typescript}`,
  `zone.js@${corePeers['zone.js'] || '~0.15.0'}`,
];

console.log(`Installing Angular ${angular}:\n  ${packages.join('\n  ')}`);
// --legacy-peer-deps: tooling that isn't swapped (angular-eslint 19) declares Angular 19 peers.
execFileSync(npm, ['install', '--no-save', '--legacy-peer-deps', '--no-audit', '--no-fund', ...packages], {
  stdio: 'inherit',
});

const nativeLink = path.join('node_modules', '@transifex', 'native');
const localNative = path.resolve('..', 'native');
if (fs.existsSync(path.join(localNative, 'package.json'))) {
  fs.rmSync(nativeLink, { recursive: true, force: true });
  fs.symlinkSync(path.relative(path.dirname(nativeLink), localNative), nativeLink, 'dir');
  console.log(`Linked ${nativeLink} -> ${localNative}`);
}

const installed = (name) => require(path.resolve('node_modules', name, 'package.json')).version;
console.log(`Now using @angular/core ${installed('@angular/core')}, typescript ${installed('typescript')}`);

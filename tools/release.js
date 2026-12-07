// Publishes a release on github.com/re-vc/pi-bosstimer, which "Update PI Boss Timer" (update.ps1) then installs.
//   node tools/release.js [version] --notes "what's new"      (version: default = next patch, e.g. 0.2.0 -> 0.2.1)
//   node tools/release.js --dry                               (build the zip only, change nothing)
// Steps: clean tree + tests pass -> version into extension/manifest.json -> commit "Release vX" + tag -> push ->
// dist/pi-bosstimer-X.zip (extension/ + update.ps1) -> gh release create.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: root, stdio: opts.quiet ? 'pipe' : 'inherit', encoding: 'utf8', ...opts });
const out = (cmd, args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8' }).trim();

const argv = process.argv.slice(2);
const dry = argv.includes('--dry');
const ni = argv.indexOf('--notes');
const notes = ni >= 0 ? argv[ni + 1] : '';
const verArg = argv.find((a, i) => /^\d+\.\d+\.\d+$/.test(a) && argv[i - 1] !== '--notes');

const mfPath = path.join(root, 'extension', 'manifest.json');
const mf = JSON.parse(fs.readFileSync(mfPath, 'utf8'));
const cur = mf.version;
const next = verArg || cur.replace(/(\d+)$/, n => String(Number(n) + 1));

function zip(version) {
  const stage = path.join(root, 'dist', 'stage');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  fs.cpSync(path.join(root, 'extension'), path.join(stage, 'extension'), { recursive: true });
  fs.copyFileSync(path.join(root, 'update.ps1'), path.join(stage, 'update.ps1'));
  const file = path.join(root, 'dist', `pi-bosstimer-${version}.zip`);
  fs.rmSync(file, { force: true });
  run('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${stage}\\*' -DestinationPath '${file}'`]);
  fs.rmSync(stage, { recursive: true, force: true });
  return file;
}

if (dry) { console.log('built', zip(cur)); process.exit(0); }

if (!notes) { console.error('Give release notes: --notes "what changed, in players\' words"'); process.exit(1); }
if (out('git', ['status', '--porcelain'])) { console.error('Commit or stash your changes first.'); process.exit(1); }
if (!/^\d+\.\d+\.\d+$/.test(next)) { console.error(`Bad version: ${next}`); process.exit(1); }

console.log(`Release v${next} (was v${cur})`);
run('node', ['--test', 'tests']);
if (next !== cur) {
  mf.version = next;
  fs.writeFileSync(mfPath, JSON.stringify(mf, null, 2) + '\n');
  run('git', ['commit', '-q', '-am', `Release v${next}`]);
}
run('git', ['tag', `v${next}`]);
run('git', ['push', '-q', 'origin', 'main', '--tags']);
const file = zip(next);
run('gh', ['release', 'create', `v${next}`, file, '--title', `PI Boss Timer ${next}`, '--notes', notes]);
console.log(`Released v${next}: https://github.com/re-vc/pi-bosstimer/releases/tag/v${next}`);

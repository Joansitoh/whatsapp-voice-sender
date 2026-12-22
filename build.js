#!/usr/bin/env node
'use strict';

const fs       = require('fs');
const path      = require('path');
const readline  = require('readline');
const { execSync } = require('child_process');

const ROOT = __dirname;
const SRC  = path.join(ROOT, 'extension');
const OUT  = path.join(ROOT, 'outputs');

// CI builds: no version prompt, and a file name without branch and commit.
const RELEASE = process.argv.includes('--release');

function checkPrerequisites() {
  try { execSync('git --version', { stdio: 'ignore' }); }
  catch { console.error('[build] ERROR: git is not available in PATH.'); process.exit(1); }

  const nodeModules = path.join(ROOT, 'node_modules');
  if (!fs.existsSync(nodeModules)) {
    console.log('[build] Installing dependencies...');
    execSync('npm install', { cwd: ROOT, stdio: 'inherit' });
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function bumpVersion(version, type) {
  const parts = version.split('.').map(Number);
  if (parts.length < 3 || parts.some(isNaN)) return version;
  switch (type) {
    case 'patch': parts[2]++; break;
    case 'minor': parts[1]++; parts[2] = 0; break;
    case 'major': parts[0]++; parts[1] = 0; parts[2] = 0; break;
  }
  return parts.join('.');
}

function askVersionBump() {
  return new Promise((resolve) => {
    const manifestPath = path.join(SRC, 'manifest.json');
    const pkgPath      = path.join(ROOT, 'package.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const current  = manifest.version ?? '1.0.0';

    const next = {
      patch: bumpVersion(current, 'patch'),
      minor: bumpVersion(current, 'minor'),
      major: bumpVersion(current, 'major'),
    };

    console.log(`\n[build] Current version: ${current}`);
    console.log('  [1] Patch  → ' + next.patch);
    console.log('  [2] Minor  → ' + next.minor);
    console.log('  [3] Major  → ' + next.major);
    console.log('  [Enter] Keep current (' + current + ')');

    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('\nBump version? [1/2/3/Enter]: ', (answer) => {
      rl.close();
      const choice = answer.trim();
      let newVersion = current;

      if (choice === '1') newVersion = next.patch;
      else if (choice === '2') newVersion = next.minor;
      else if (choice === '3') newVersion = next.major;

      if (newVersion !== current) {
        manifest.version = newVersion;
        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

        if (fs.existsSync(pkgPath)) {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
          pkg.version = newVersion;
          fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
        }

        console.log(`[build] Version updated: ${current} → ${newVersion}`);
      } else {
        console.log(`[build] Version kept: ${current}`);
      }
      resolve();
    });
  });
}

function gitInfo() {
  let branch = 'unknown', hash = 'unknown';
  try {
    branch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim();
    hash   = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    branch = branch.replace(/[/\\]/g, '-');
  } catch {}
  return { branch, hash };
}

function zipExtension() {
  // Loaded here, after checkPrerequisites() had the chance to install it.
  const archiver = require('archiver');
  const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
  const version  = manifest.version ?? 'unknown';

  fs.mkdirSync(OUT, { recursive: true });
  const { branch, hash } = gitInfo();
  const suffix  = RELEASE ? '' : `-${branch}-${hash}`;
  const zipName = `whatsapp-voice-sender-v${version}${suffix}.zip`;
  const zipPath = path.join(OUT, zipName);
  if (fs.existsSync(zipPath)) fs.rmSync(zipPath);

  return new Promise((resolve, reject) => {
    const output  = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => {
      console.log(`[build] zipped  ${zipName}  (${formatBytes(archive.pointer())})`);
      resolve();
    });
    archive.on('error', reject);

    archive.pipe(output);
    archive.directory(SRC, false);
    archive.finalize();
  });
}

(async () => {
  checkPrerequisites();
  const t0 = Date.now();
  try {
    if (!RELEASE) await askVersionBump();
    await zipExtension();
    console.log(`\n[build] Done in ${Date.now() - t0} ms`);
  } catch (err) {
    console.error('[build] ERROR:', err.message ?? err);
    process.exit(1);
  }
})();

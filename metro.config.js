// Metro configuration (research §3).
// - tflite models and png fixtures are bundled as assets.
// - Workspace packages (package.json "workspaces", e.g. @facebreak/core) resolve straight to their
//   real directory. npm links them into node_modules with a junction whose target can differ in
//   drive-letter case on Windows (c:\ vs C:\), and Metro's case-sensitive file map then cannot find
//   the package (research A-40).
// - When APP_VARIANT=production, every module that resolves under src/testing/ is replaced by the
//   file with the same name under src/testing-stub/. A missing stub fails the build instead of
//   falling back to the real test-only module (research A-34).
const fs = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const testingDir = path.join(projectRoot, 'src', 'testing') + path.sep;
const stubDir = path.join(projectRoot, 'src', 'testing-stub');

/**
 * Maps a resolved file path under src/testing/ to its production stub.
 * Returns null when the path is not under src/testing/. Throws when the stub is missing.
 */
function stubFor(filePath) {
  if (!filePath.startsWith(testingDir)) return null;
  const relative = filePath.slice(testingDir.length);
  const stubPath = path.join(stubDir, relative);
  if (!fs.existsSync(stubPath)) {
    throw new Error(
      `Production build imports src/testing/${relative.split(path.sep).join('/')}, ` +
        `but src/testing-stub/${relative.split(path.sep).join('/')} does not exist. ` +
        'Add a stub with the same exports (research A-34).',
    );
  }
  return stubPath;
}

/** Maps each workspace package name to its directory, from the root package.json "workspaces". */
function workspacePackages() {
  const rootPackage = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
  const packages = new Map();
  for (const pattern of rootPackage.workspaces || []) {
    const wildcard = pattern.endsWith('/*');
    const base = path.join(projectRoot, wildcard ? pattern.slice(0, -2) : pattern);
    const dirs = wildcard
      ? fs
          .readdirSync(base, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => path.join(base, entry.name))
      : [base];
    for (const dir of dirs) {
      const manifest = path.join(dir, 'package.json');
      if (fs.existsSync(manifest)) packages.set(JSON.parse(fs.readFileSync(manifest, 'utf8')).name, dir);
    }
  }
  return packages;
}

/** Rewrites "<workspace package>[/subpath]" to an absolute path inside that package; else returns the name. */
function workspaceTarget(packages, moduleName) {
  for (const [name, dir] of packages) {
    if (moduleName === name) return dir;
    if (moduleName.startsWith(name + '/')) return path.join(dir, moduleName.slice(name.length + 1));
  }
  return moduleName;
}

function createConfig() {
  const config = getDefaultConfig(projectRoot);
  config.resolver.assetExts = [...new Set([...config.resolver.assetExts, 'tflite', 'png'])];

  const packages = workspacePackages();
  const production = (process.env.APP_VARIANT || 'production') === 'production';
  const upstream = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, moduleName, platform) => {
    const target = workspaceTarget(packages, moduleName);
    const resolution = upstream
      ? upstream(context, target, platform)
      : context.resolveRequest(context, target, platform);
    if (production && resolution && resolution.type === 'sourceFile') {
      const stub = stubFor(resolution.filePath);
      if (stub) return { type: 'sourceFile', filePath: stub };
    }
    return resolution;
  };
  return config;
}

module.exports = createConfig();

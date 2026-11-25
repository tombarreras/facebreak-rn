// Metro configuration (research §3).
// - tflite models and png fixtures are bundled as assets.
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

function createConfig() {
  const config = getDefaultConfig(projectRoot);
  config.resolver.assetExts = [...new Set([...config.resolver.assetExts, 'tflite', 'png'])];

  if ((process.env.APP_VARIANT || 'production') === 'production') {
    const upstream = config.resolver.resolveRequest;
    config.resolver.resolveRequest = (context, moduleName, platform) => {
      const resolution = upstream
        ? upstream(context, moduleName, platform)
        : context.resolveRequest(context, moduleName, platform);
      if (resolution && resolution.type === 'sourceFile') {
        const stub = stubFor(resolution.filePath);
        if (stub) return { type: 'sourceFile', filePath: stub };
      }
      return resolution;
    };
  }
  return config;
}

module.exports = createConfig();

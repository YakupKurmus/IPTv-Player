const { execFileSync } = require('node:child_process');
const path = require('node:path');

/**
 * Ad-hoc sign macOS app bundles on Apple Silicon so macOS never reports
 * "App ist beschädigt" due to an invalidated Electron template signature.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') {
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);

  console.log(`[afterPack] Ad-hoc signing macOS app bundle: ${appPath}`);
  try {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], {
      stdio: 'inherit',
    });
    console.log('[afterPack] Ad-hoc signing completed successfully.');
  } catch (err) {
    console.warn('[afterPack] codesign failed (continuing):', err?.message || err);
  }
};

// Resolves a bundled asset (the module ID from `require()`) to a URI that file readers accept.
//
// In development builds bundled assets are served over http, but in Android release builds they
// are embedded as resources and resolve to a bare resource name such as `assets_models_agemodel5`.
// Neither java.net.URL (react-native-fast-tflite) nor expo-file-system can open a bare name. For
// images, expo-asset also marks such an asset as already downloaded, with that name as its
// localUri, so `downloadAsync()` does nothing. Clearing that state lets expo-asset's native
// download copy the resource to a `file://` cache path.
import { Asset } from 'expo-asset';

function hasScheme(uri: string | null): uri is string {
  return uri !== null && uri.includes(':');
}

/** A `file://` (or other scheme-qualified) URI for the bundled asset with this module ID. */
export async function bundledFileUri(moduleId: number): Promise<string> {
  const asset = Asset.fromModule(moduleId);
  if (asset.downloaded && !hasScheme(asset.localUri)) {
    asset.downloaded = false;
    asset.localUri = null;
  }
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri;
}

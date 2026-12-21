import vocabulary from '../../assets/models/potion.rvec';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { WordVectors } from './vectors';

export async function bundledSearch() {
  const asset = Asset.fromModule(vocabulary);
  // In a release, downloadAsync copies an embedded Android resource to a file.
  // Do not fetch a URL if the asset was omitted or a dev server is attached.
  if (/^[a-z]+:/i.test(asset.uri) && !/^(file|asset):/i.test(asset.uri)) return;
  const local = (await asset.downloadAsync()).localUri;
  if (local) return new WordVectors(await new File(local).bytes());
}

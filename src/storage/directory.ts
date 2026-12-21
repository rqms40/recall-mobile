import { Directory, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { nativeBridge } from '../ai/system';

export function privateDirectory() {
  if (Platform.OS === 'ios') {
    const url = nativeBridge?.preparePrivateDirectory?.();
    if (!url) throw new Error('Device protection unavailable');
    return new Directory(url);
  }
  const dir = new Directory(Paths.document, 'Recall');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

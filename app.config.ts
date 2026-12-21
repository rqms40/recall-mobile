import type { ConfigContext, ExpoConfig } from 'expo/config';

// A separate application sandbox lets the destructive E2E suite use only fixtures.
// Store builds always retain the identifiers in app.json.
export default function config({ config }: ConfigContext): ExpoConfig {
  const release = process.env.RECALL_RELEASE;
  if (release === 'beta' || release === 'production') {
    return { ...config, extra: { ...config.extra, release } } as ExpoConfig;
  }
  if (process.env.RECALL_QA !== '1' || process.env.EAS_BUILD || process.env.EAS_BUILD_PROFILE) {
    return config as ExpoConfig;
  }
  return {
    ...config,
    name: 'Recall QA',
    slug: 'recall',
    scheme: 'recall-qa',
    android: { ...config.android, package: 'com.rqms40.recall.qa' },
    ios: { ...config.ios, bundleIdentifier: 'com.rqms40.recall.qa' },
  };
}

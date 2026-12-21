const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const domains = [
  'root',
  'file',
  'database',
  'sharedpref',
  'external',
  'device_root',
  'device_file',
  'device_database',
  'device_sharedpref',
];
const excluded = domains
  .map((domain) => '    <exclude domain="' + domain + '" path="."/>')
  .join('\n');
const xml = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
${excluded}
  </cloud-backup>
  <device-transfer>
${excluded}
  </device-transfer>
  <cross-platform-transfer platform="ios">
${excluded}
  </cross-platform-transfer>
</data-extraction-rules>
`;

module.exports = function withPrivateStorage(config) {
  withAndroidManifest(config, (project) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(project.modResults);
    Object.assign(application.$, {
      'android:allowBackup': 'false',
      'android:fullBackupContent': 'false',
      'android:dataExtractionRules': '@xml/recall_no_transfer',
    });
    return project;
  });
  return withDangerousMod(config, [
    'android',
    async (project) => {
      const folder = path.join(
        project.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml',
      );
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'recall_no_transfer.xml'), xml);
      return project;
    },
  ]);
};

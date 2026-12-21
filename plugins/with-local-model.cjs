const { withProjectBuildGradle, withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

// llama.rn 0.13 publishes checksum-pinned native binaries, but its Android
// gradle.properties defaults to recompiling every CPU variant from C++.
// Keep the JNI wrapper compiled against this app's RN, as the package intends.
module.exports = function withLocalModel(config) {
  withProjectBuildGradle(config, (project) => {
    if (!project.modResults.contents.includes('rnllamaBuildFromSource')) {
      project.modResults.contents +=
        '\n' +
        `
subprojects { child ->
  if (child.name == "llama.rn") {
    child.ext.rnllamaBuildFromSource = "false"
  }
}
`;
    }
    return project;
  });
  return withDangerousMod(config, [
    'android',
    async (project) => {
      const rules = path.join(project.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      const line = '-keep class com.rnllama.** { *; }';
      if (!fs.readFileSync(rules, 'utf8').includes(line))
        fs.appendFileSync(rules, '\n' + line + '\n');
      return project;
    },
  ]);
};

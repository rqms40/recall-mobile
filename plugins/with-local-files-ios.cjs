const { withPodfile } = require('expo/config-plugins');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// ExpoFileSystem also supports the legacy PhotoKit URL schemes. Recall
// needs local files and downloads only. Keep the installed package intact,
// including the original podspec, module names and privacy manifest.
const hashes = {
  'FileSystemHelpers.swift': '10a18743516a7d518965a0f9cf33b2409702a89a08b928eb41b9fdb699c9fd39',
  'FileSystemLegacyModule.swift':
    'e68892aa50a3a6ddf287d48ed6e6edf07fa061eaf18198ab21b307ebe10ba80b',
};
function withoutPhotos(file, source) {
  if (createHash('sha256').update(source).digest('hex') !== hashes[file]) {
    throw Error('Review expo-file-system changes before rebuilding ' + file);
  }
  const swift = source.replace('import Photos', 'import Foundation');
  if (file === 'FileSystemHelpers.swift') {
    return swift
      .replace('\nprivate let assetIdentifier = "ph://"\n', '')
      .split('\ninternal func isPHAsset(')[0];
  }
  return swift
    .replace(/  private lazy var resourceManager = PHAssetResourceManager\(\)\n/, '')
    .replace(/      case "assets-library", "ph":[\s\S]*?(?=      default:)/, '')
    .replace(/      if isPHAsset\([\s\S]*?\n      }\n\n/, '')
    .replace(/      } else if \["ph", "assets-library"\][\s\S]*?(?=      } else {)/, '');
}

function prepareLocalFiles(source, ios, podfile) {
  // Autolinking deliberately skips pod registration when a target already
  // specifies the pod. The Expo modules provider still registers its classes.
  const registration = "  pod 'ExpoFileSystem', :path => './RecallFileSystem/ios'";
  const marker = /^  use_expo_modules!$/gm;
  if (podfile.match(marker)?.length !== 1) throw Error('Review the Expo Podfile target');
  const result = podfile.includes(registration)
    ? podfile
    : podfile.replace(marker, registration + '\n$&');
  if (
    result.match(/^\s*pod ['"]ExpoFileSystem['"]/gm)?.length !== 1 ||
    !result.includes(registration + '\n  use_expo_modules!')
  ) {
    throw Error('Conflicting ExpoFileSystem registration in Podfile');
  }
  const version = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).version;
  if (version !== '58.0.18') throw Error('Review the iOS sources for expo-file-system ' + version);
  const files = Object.keys(hashes).map((name) => {
    const file = path.join('ios', 'Legacy', name);
    return [file, withoutPhotos(name, fs.readFileSync(path.join(source, file), 'utf8'))];
  });
  const target = path.join(ios, 'RecallFileSystem');
  const stamp = '.recall-generated';
  if (fs.existsSync(target)) {
    if (!fs.lstatSync(target).isDirectory() || !fs.existsSync(path.join(target, stamp))) {
      throw Error('Refusing to replace an unrecognized RecallFileSystem directory');
    }
    fs.rmSync(target, { recursive: true });
  }
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, stamp), version);
  for (const name of ['LICENSE', 'package.json', 'ios']) {
    fs.cpSync(path.join(source, name), path.join(target, name), {
      recursive: true,
      filter: (file) => !/^EXFileSystemAssetLibraryHandler\.[hm]$/.test(path.basename(file)),
    });
  }
  for (const [file, text] of files) fs.writeFileSync(path.join(target, file), text);
  return result;
}

module.exports = function withLocalFilesIOS(config) {
  return withPodfile(config, (project) => {
    const { projectRoot, platformProjectRoot } = project.modRequest;
    const file = require.resolve('expo-file-system/package.json', { paths: [projectRoot] });
    project.modResults.contents = prepareLocalFiles(
      path.dirname(file),
      platformProjectRoot,
      project.modResults.contents,
    );
    return project;
  });
};
module.exports.prepareLocalFiles = prepareLocalFiles;

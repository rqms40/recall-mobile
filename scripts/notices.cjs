// Build the offline license reader from installed license texts. No HTTP.
// Keep the output under src so Metro bundles it even on the first offline launch.
const fs = require('node:fs');
const path = require('node:path');
const read = (file) =>
  fs
    .readFileSync(path.resolve(__dirname, '..', file), 'utf8')
    .replace(/\r\n/g, '\n')
    .trim();
const output = path.resolve(__dirname, '../src/content/notices.json');
const dep = (file) => read('node_modules/' + file);

function notices() {
  const entries = [];
  const add = (name, detail, ...sections) => entries.push({ name, detail, sections });
  const font = '@expo-google-fonts/manrope';
  const apache = read('assets/models/Qwen-LICENSE.txt');
  const sqlcipher = dep('expo-sqlite/vendor/sqlcipher/sqlite3.c').match(
    /\/\*\s*\n\*\* SQLCipher\n\*\* sqlcipher\.h developed[\s\S]*?\*\//,
  )?.[0];
  if (!sqlcipher) throw Error('Review the bundled SQLCipher license');
  add(
    'Manrope',
    'SIL Open Font License 1.1 · MIT',
    dep(font + '/LICENSE_FONT'),
    dep(font + '/LICENSE'),
  );
  add('Lucide and Feather', 'ISC · MIT', dep('lucide-react-native/LICENSE'));
  add(
    'Potion multilingual 128M',
    'MIT · Built-in word vectors',
    'MinishLab · potion-multilingual-128M\nRecall uses a Latin word subset quantized to 4 bits for offline search. Original model revision 73908c3438cf03b6a01bcb9611d62b23d0726f08.',
    read('assets/models/LICENSE'),
  );
  add(
    'Qwen2.5 0.5B Instruct',
    'Apache 2.0 · Optional download',
    'Qwen Team · Q4_K_M GGUF\nThe unmodified weights are requested from the Qwen repository on Hugging Face only when you choose Download. Model revision 9217f5db79a29953eb74d5343926648285ec7e67.',
    apache,
  );
  add(
    'Gemma 4 E2B IT',
    'Apache 2.0 · Optional download',
    'Google · QAT Q4_0 GGUF\nThe unmodified text weights are requested from Google’s repository on Hugging Face only when you choose Download. Model revision 675cff42a74c774d6cb76f76d8eacb49b48c9b93.',
    apache,
  );
  add(
    'SQLCipher and SQLite',
    'BSD license · Public domain',
    sqlcipher
      .slice(2, -2)
      .replace(/^\*\* ?/gm, '')
      .trim(),
    'This product includes software developed by the SQLite Project. SQLite is in the public domain.',
  );
  add(
    'OpenSSL',
    'Apache 2.0 · Android database',
    'Copyright (c) The OpenSSL Project. All rights reserved.\nThis product includes software developed by the OpenSSL Project for use in the OpenSSL Toolkit (https://www.openssl.org/).',
    apache,
  );
  const llama = 'llama.rn/vendor/llama.cpp/';
  add(
    'llama.rn and llama.cpp',
    'MIT · Local inference',
    dep('llama.rn/LICENSE'),
    dep(llama + 'LICENSE'),
  );
  const vendor = llama + 'vendor/';
  const mit = dep(llama + 'LICENSE').slice(
    dep(llama + 'LICENSE').indexOf('Permission is hereby granted'),
  );
  add(
    'Inference libraries',
    'Included third-party notices',
    'JSON for Modern C++ · MIT\nCopyright 2013 - 2025 Niels Lohmann <https://nlohmann.me>\n\n' +
      mit,
    ...[
      'cpp-httplib/LICENSE',
      'hash/xxhash/LICENSE',
      'hash/rotate-bits/LICENSE.md',
      'hash/sha256/LICENSE',
    ].map((name) => name.split('/LICENSE')[0] + '\n\n' + dep(vendor + name)),
    dep('llama.rn/vendor/codec.cpp/LICENSE'),
    'PocketFFT\n\n' + dep('llama.rn/vendor/codec.cpp/src/third_party/pocketfft/LICENSE.md'),
  );
  // Group packages that supply byte-identical notices. expo-router is
  // distributed under the Expo monorepo's MIT license.
  const groups = new Map();
  const deps = Object.keys(JSON.parse(read('package.json')).dependencies).sort();
  for (const name of [...deps, 'expo-modules-core']) {
    if ([font, 'llama.rn', 'lucide-react-native'].includes(name)) continue;
    const metadata = JSON.parse(dep(name + '/package.json'));
    if (metadata.license !== 'MIT') throw Error('Review the license for ' + name);
    const license = dep((name === 'expo-router' ? 'expo' : name) + '/LICENSE');
    if (!groups.has(license)) groups.set(license, []);
    groups.get(license).push(name);
  }
  const sections = [];
  for (const [license, packages] of groups) {
    if (packages.includes('expo')) add('Expo and Expo Router', 'MIT', packages.join(', '), license);
    else if (packages.includes('react'))
      add('React and React Native', 'MIT', packages.join(', '), license);
    else sections.push(packages.join(', ') + '\n\n' + license);
  }
  add('React Native libraries', 'MIT · Gestures, motion, screens and SVG', ...sections);
  return entries;
}
if (require.main === module) {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(notices(), null, 2) + '\n');
}
module.exports = { notices };

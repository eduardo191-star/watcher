const fs = require('fs');
const pkg = require('../package.json');

const dir = `${__dirname}/..`;
const triples = [
  {
    platform: 'darwin',
    arch: 'x64',
  },
  {
    platform: 'darwin',
    arch: 'arm64',
  },
  {
    platform: 'win32',
    arch: 'x64',
  },
  {
    platform: 'win32',
    arch: 'arm64',
  },
  {
    platform: 'linux',
    arch: 'x64',
    libc: 'glibc',
  },
  {
    platform: 'linux',
    arch: 'x64',
    libc: 'musl',
  },
  {
    platform: 'linux',
    arch: 'arm64',
    libc: 'glibc',
  },
  {
    platform: 'linux',
    arch: 'arm64',
    libc: 'musl',
  },
  {
    platform: 'linux',
    arch: 'arm',
    libc: 'glibc',
  },
  {
    platform: 'linux',
    arch: 'arm',
    libc: 'musl',
  },
  {
    platform: 'android',
    arch: 'arm64',
    // Bionic, so no libc suffix. The fork cannot publish into the @parcel
    // scope, hence the unscoped name index.js falls back to on Android.
    fallbackName: 'watcher-android-arm64',
  },
  {
    platform: 'freebsd',
    arch: 'x64',
  },
];

let optionalDependencies = {};

try {
  fs.mkdirSync(dir + '/npm');
} catch (err) {}

for (let triple of triples) {
  // Add the libc field to package.json to avoid downloading both
  // `gnu` and `musl` packages in Linux.
  let {platform, arch, libc} = triple;
  let t = `${platform}-${arch}`;
  if (libc) {
    t += '-' + libc;
  }

  // A workflow builds one platform at a time, so only packages whose prebuild
  // exists are emitted. Copying the full list failed with ENOENT for every
  // other target.
  let prebuild = `${dir}/prebuilds/${platform}-${arch}/@parcel+watcher.${
    libc || 'glibc'
  }.node`;
  if (!fs.existsSync(prebuild)) {
    continue;
  }

  buildNode(triple, t);
}

// Nothing was built for a platform the top-level package still lists would
// make npm install a tarball with no matching binary, so the list is narrowed
// to the packages that were actually emitted.
for (let name of Object.keys(optionalDependencies)) {
  let t = name.replace('@parcel/watcher-', '');
  if (!fs.existsSync(`${dir}/npm/${t}/watcher.node`)) {
    delete optionalDependencies[name];
  }
}

try {
  fs.mkdirSync(dir + '/npm/watcher');
} catch (err) {}
for (let file of pkg.files) {
  fs.cpSync(`${dir}/${file}`, `npm/watcher/${file}`, {recursive: true});
}
pkg.optionalDependencies = optionalDependencies;
fs.writeFileSync(
  `${dir}/npm/watcher/package.json`,
  JSON.stringify(pkg, false, 2) + '\n',
);

function buildNode(triple, t) {
  let pkg2 = {...pkg};
  pkg2.name = triple.fallbackName || `@parcel/watcher-${t}`;
  pkg2.os = [triple.platform];
  pkg2.cpu = [triple.arch];
  if (triple.libc) {
    pkg2.libc = [triple.libc];
  }
  pkg2.main = 'watcher.node';
  pkg2.files = ['watcher.node'];
  delete pkg2.binary;
  delete pkg2.devDependencies;
  delete pkg2.dependencies;
  delete pkg2.optionalDependencies;
  delete pkg2.targets;
  delete pkg2.scripts;
  delete pkg2.types;
  delete pkg2['lint-staged'];
  delete pkg2.husky;

  optionalDependencies[pkg2.name] = pkg.version;

  try {
    fs.mkdirSync(dir + '/npm/' + t);
  } catch (err) {}
  fs.writeFileSync(
    `${dir}/npm/${t}/package.json`,
    JSON.stringify(pkg2, false, 2) + '\n',
  );
  fs.copyFileSync(
    `${dir}/prebuilds/${triple.platform}-${triple.arch}/@parcel+watcher.${
      triple.libc || 'glibc'
    }.node`,
    `${dir}/npm/${t}/watcher.node`,
  );
  fs.writeFileSync(
    `${dir}/npm/${t}/README.md`,
    `This is the ${t} build of @parcel/watcher. See https://github.com/parcel-bundler/watcher for details.`,
  );
  fs.copyFileSync(`${dir}/LICENSE`, `${dir}/npm/${t}/LICENSE`);
}

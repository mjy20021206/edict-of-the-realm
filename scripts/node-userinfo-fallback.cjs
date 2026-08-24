const osModules = [require('node:os'), require('os')];

if (typeof process.geteuid !== 'function') {
  Object.defineProperty(process, 'geteuid', {
    configurable: true,
    value: () => 0,
  });
}

for (const os of osModules) {
  try {
    os.userInfo();
  } catch {
    Object.defineProperty(os, 'userInfo', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: () => ({
        uid: -1,
        gid: -1,
        username: process.env.USERNAME || 'codex',
        homedir: process.env.USERPROFILE || process.cwd(),
        shell: null,
      }),
    });
  }
}

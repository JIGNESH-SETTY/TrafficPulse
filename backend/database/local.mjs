// Optional development cluster. Never change the user's installed PostgreSQL service.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

function binary(name) {
  if (process.env.PG_BIN) return join(process.env.PG_BIN, name);
  if (process.platform === 'win32') {
    for (const version of [18, 17, 16, 15, 14]) {
      const path = join(
        process.env.ProgramFiles,
        'PostgreSQL',
        String(version),
        'bin',
        name + '.exe'
      );
      if (existsSync(path)) return path;
    }
  }
  return name;
}

export function localDatabase(directory = '.trafficpulse', port = 15439) {
  const root = resolve(directory);
  const data = join(root, 'data');
  const secret = join(root, 'password');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (!existsSync(secret)) {
    writeFileSync(secret, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  }
  const password = readFileSync(secret, 'utf8').trim();
  const run = (name, args) =>
    execFileSync(binary(name), args, { windowsHide: true, stdio: 'inherit' });
  if (!existsSync(join(data, 'PG_VERSION'))) {
    run('initdb', [
      '-D',
      data,
      '-U',
      'pulse',
      '--auth=scram-sha-256',
      '--pwfile',
      secret,
      '-E',
      'UTF8',
      '--no-locale',
    ]);
  }
  const control = (...args) => run('pg_ctl', ['-D', data, '-w', ...args]);
  // An interrupted process can leave a stale PID file. Let PostgreSQL check it.
  const running = () =>
    spawnSync(binary('pg_ctl'), ['-D', data, 'status'], { windowsHide: true, stdio: 'ignore' })
      .status === 0;
  const owned = !running();
  if (owned) {
    control(
      '-l',
      join(root, 'postgres.log'),
      '-o',
      `-h 127.0.0.1 -p ${port}${process.platform === 'win32' ? '' : " -c unix_socket_directories=''"}`,
      'start'
    );
  }
  return {
    url: `postgres://pulse:${password}@127.0.0.1:${port}/postgres`,
    stop: () => {
      if (owned && running()) control('stop', '-m', 'fast');
    },
  };
}

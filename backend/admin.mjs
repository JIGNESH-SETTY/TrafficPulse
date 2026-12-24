import { randomBytes } from 'node:crypto';
import { localDatabase } from './database/local.mjs';
import { connect, migrate } from './database/runs.mjs';
import { passwordKey } from './accounts.mjs';
const username = process.argv[2]?.toLowerCase();
if (!username) throw Error('Provide the local username.');
const local = process.env.DATABASE_URL ? null : localDatabase();
const pool = connect(process.env.DATABASE_URL || local.url);
try {
  await migrate(pool);
  const password = randomBytes(18).toString('base64url');
  const salt = randomBytes(32).toString('hex');
  const result = await pool.query(
    'UPDATE workspaces SET password_key=$1,salt=$2,expires_at=now() WHERE username=$3',
    [await passwordKey(password, salt), salt, username]
  );
  if (!result.rowCount) throw Error('Unknown account');
  console.log('New password (save privately):', password);
} finally {
  await pool.end();
  local?.stop();
}

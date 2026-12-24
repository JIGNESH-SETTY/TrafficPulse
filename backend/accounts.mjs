import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';

const derive = promisify(scrypt);
const randomToken = () => randomBytes(32).toString('hex');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const cookieOptions = {
  secure: Boolean(process.env.PULSE_HOSTED),
  httpOnly: true,
  sameSite: 'strict',
  path: '/api/v1',
};
const credentials = z
  .object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{3,32}$/),
    password: z.string().min(12).max(128),
  })
  .strict();

export function passwordKey(password, salt) {
  return derive(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 });
}

function token(req, name) {
  const entry = req.headers.cookie?.split(/; */).find((part) => part.startsWith(name + '='));
  return digest(entry?.slice(name.length + 1) ?? '');
}

// The original guest cookie stays separate so logout restores the same guest history.
export async function identify(pool, req, res) {
  const { rows } = await pool.query(
    `SELECT id, username FROM workspaces
     WHERE (username IS NOT NULL AND token_hash=$1 AND expires_at>now())
        OR (username IS NULL AND token_hash=$2)
     ORDER BY username NULLS LAST LIMIT 1`,
    [token(req, 'pulse_account'), token(req, 'pulse')]
  );
  if (rows.length) return rows[0];
  if (req.path !== '/targets') return null;
  const guest = randomToken();
  const result = await pool.query(
    'INSERT INTO workspaces(token_hash) VALUES($1) RETURNING id,username',
    [digest(guest)]
  );
  res.cookie('pulse', guest, { ...cookieOptions, maxAge: 365 * 86400000 });
  return result.rows[0];
}

export function accountRoutes(api, pool) {
  api.get('/account', (req, res) =>
    res.json({ username: req.identity.username, workspace: req.identity.id })
  );
  api.post('/logout', async (req, res) => {
    await pool.query(
      'UPDATE workspaces SET expires_at=now() WHERE username IS NOT NULL AND token_hash=$1',
      [token(req, 'pulse_account')]
    );
    res.clearCookie('pulse_account', cookieOptions);
    res.json({ username: null });
  });

  // This local installation has one sign-in form. Bound expensive scrypt work.
  let attempts = [],
    pending = false;
  api.post(['/register', '/login', '/password'], async (req, res) => {
    const changing = req.path === '/password';
    const input = changing
      ? credentials
          .extend({ replacement: z.string().min(12).max(128) })
          .safeParse({ ...req.body, username: req.identity.username })
      : credentials.safeParse(req.body);
    if (!input.success)
      return res.status(422).json({
        error:
          'Use 3–32 letters, numbers or underscores for the username and 12–128 characters for the password.',
      });
    attempts = attempts.filter((time) => Date.now() - time < 60000);
    if (pending || attempts.length >= 10)
      return res.status(429).json({ error: 'Please wait a minute before trying again.' });
    attempts.push(Date.now());
    pending = true;
    try {
      const { username, password } = input.data;
      const session = randomToken();
      const hash = digest(session);
      if (req.path === '/register') {
        const salt = randomToken();
        const key = await passwordKey(password, salt);
        const result = await pool.query(
          `INSERT INTO workspaces(username,password_key,salt,token_hash,expires_at)
           VALUES($1,$2,$3,$4,now()+interval '12 hours') ON CONFLICT(username) DO NOTHING`,
          [username, key, salt, hash]
        );
        if (!result.rowCount) return res.status(409).json({ error: 'That username is taken.' });
      } else {
        const { rows } = await pool.query(
          'SELECT salt,password_key FROM workspaces WHERE username=$1',
          [username]
        );
        const account = rows[0];
        const key = await passwordKey(password, account?.salt ?? randomToken());
        if (!account || !timingSafeEqual(key, account.password_key))
          return res.status(401).json({ error: 'Incorrect username or password.' });
        // A new login invalidates the previous device's session.
        const salt = changing ? randomToken() : account.salt;
        const replacement = changing ? await passwordKey(input.data.replacement, salt) : key;
        const updated = await pool.query(
          "UPDATE workspaces SET token_hash=$1,salt=$4,password_key=$5, expires_at=now()+interval '12 hours' WHERE username=$2 AND password_key=$3",
          [hash, username, key, salt, replacement]
        );
        if (!updated.rowCount) return res.status(401).json({ error: 'Sign in again.' });
      }
      res.cookie('pulse_account', session, { ...cookieOptions, maxAge: 12 * 3600000 });
      res.json({ username });
    } finally {
      pending = false;
    }
  });
}

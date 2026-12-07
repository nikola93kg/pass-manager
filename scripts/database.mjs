import { writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { createConnection } from 'mysql2/promise';
import { adminEmail } from '../lib/auth/identity.mjs';
import { databaseOptions } from '../lib/db/options.mjs';
import { encodeTotpSeed, hashPassword, matchingTotpStep, mfaEncryptionKey, sealTotp } from '../lib/auth/credentials.mjs';
import { migrate, migrationBundle, sqlBatch, sqlText } from './migrate.mjs';

async function promptHidden(label) {
  const state = spawnSync('stty', ['-g'], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8' });
  if (state.status !== 0 || !state.stdout.trim()) throw new Error('Trusted interactive terminal required.');
  const toggle = spawnSync('stty', ['-echo'], { stdio: 'inherit' });
  if (toggle.status !== 0) throw new Error('Could not disable terminal echo.');
  process.stdout.write(label);
  const input = createInterface({ input: process.stdin, terminal: false });
  const lines = input[Symbol.asyncIterator]();
  try {
    const result = await lines.next();
    if (result.done) throw new Error('Input ended.');
    return result.value;
  } finally {
    input.close();
    spawnSync('stty', [state.stdout.trim()], { stdio: 'inherit' });
    process.stdout.write('\n');
  }
}

// Restore terminal echo even if Ctrl+C interrupts a hidden prompt.
const interrupted = () => {
  spawnSync('stty', ['echo'], { stdio: 'inherit' });
  process.exit(130);
};

async function configureAdmin(connection, recover, output) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Trusted interactive terminal required.');
  mfaEncryptionKey().fill(0);
  if (output && !process.env.DB_NAME) throw new Error('Set DB_NAME to the exact dedicated schema.');
  const [[existing]] = connection
    ? await connection.query('SELECT email, credential_version FROM pass_admin WHERE id = 1')
    : [[]];
  if (connection && Boolean(existing) !== recover) throw new Error(recover ? 'No administrator exists.' : 'Administrator already exists. Use admin recover for owner-led recovery.');

  process.on('SIGINT', interrupted);
  const seed = randomBytes(20);
  try {
    const parsedEmail = adminEmail.safeParse(existing?.email ?? await promptHidden('Administrator email: '));
    if (!parsedEmail.success) throw new Error('Invalid email.');
    const email = parsedEmail.data;
    if (recover && await promptHidden('Type RECOVER to replace login credentials and revoke all sessions: ') !== 'RECOVER') {
      throw new Error('Recovery cancelled.');
    }

    const password = await promptHidden('New application password (at least 16 characters, separate from master password): ');
    if (Array.from(password).length < 16 || password.length > 256 ||
        password !== await promptHidden('Repeat the application password: ')) {
      throw new Error('Passwords differ or do not meet the length requirement.');
    }
    const hash = await hashPassword(password);

    console.log('Add a time-based entry in your authenticator (SHA-1, 6 digits, 30 seconds).');
    console.log(`Enrollment seed for ${email}: ${encodeTotpSeed(seed)}`);
    const step = matchingTotpStep(seed, (await promptHidden('Enter the current authenticator code: ')).trim());
    if (step === null) throw new Error('Code did not match. No administrator changes were made.');
    const box = sealTotp(seed);
    const version = randomBytes(16);

    if (output) {
      const values = `password_hash = ${sqlText(hash)}, totp_box = X'${box.toString('hex')}',
        credential_version = X'${version.toString('hex')}', last_totp_step = ${step}`;
      const change = recover ? `
        UPDATE pass_admin SET ${values} WHERE id = 1 AND BINARY email = ${sqlText(email)};
        IF ROW_COUNT() <> 1 THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Administrator missing or email mismatch';
        END IF;
        DELETE FROM pass_sessions WHERE admin_id = 1;
        DELETE FROM pass_rate_limits;
      ` : `INSERT INTO pass_admin SET id = 1, email = ${sqlText(email)}, ${values};`;
      await writeFile(output, sqlBatch(process.env.DB_NAME, `START TRANSACTION;
        ${change}
        INSERT INTO pass_security_events (event) VALUES ('${recover ? 'admin_recovered' : 'admin_bootstrapped'}');
        COMMIT;`), { mode: 0o600, flag: 'wx' });
      console.log('Owner SQL written. Apply it once using the Hostinger MariaDB CLI and securely remove the file.');
      return;
    }

    await connection.beginTransaction();
    try {
      if (recover) {
        const [updated] = await connection.execute(
          'UPDATE pass_admin SET password_hash = ?, totp_box = ?, credential_version = ?, last_totp_step = ? WHERE id = 1 AND credential_version = ?',
          [hash, box, version, step, existing.credential_version]
        );
        if (updated.affectedRows !== 1) throw new Error('Configuration changed concurrently.');
        await connection.query('DELETE FROM pass_sessions WHERE admin_id = 1');
        await connection.query('DELETE FROM pass_rate_limits');
      } else {
        await connection.execute(
          'INSERT INTO pass_admin (id, email, password_hash, credential_version, totp_box, last_totp_step) VALUES (1, ?, ?, ?, ?, ?)',
          [email, hash, version, box, step]
        );
      }
      await connection.execute('INSERT INTO pass_security_events (event) VALUES (?)', [recover ? 'admin_recovered' : 'admin_bootstrapped']);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    }
    console.log('Administrator configured. Allow the authenticator code to roll over before signing in.');
  } finally {
    seed.fill(0);
    process.off('SIGINT', interrupted);
  }
}

const [command, ...args] = process.argv.slice(2);
const action = command === 'admin' ? args.shift() : undefined;
const output = args.length === 2 && args[0] === '--sql' ? args[1] : undefined;
try {
  if ((command !== 'migrate' && !(command === 'admin' && ['bootstrap', 'recover'].includes(action))) ||
      (args.length && !output)) {
    throw new Error('Use migrate or admin bootstrap|recover, optionally followed by --sql <new-file>.');
  }
  if (output) {
    if (command === 'migrate') {
      await writeFile(output, await migrationBundle(process.env.DB_NAME), { mode: 0o600, flag: 'wx' });
    } else {
      await configureAdmin(null, action === 'recover', output);
    }
  } else {
    const connection = await createConnection(databaseOptions());
    try {
      if (command === 'migrate') await migrate(connection, name => console.log(`Applied ${name}`));
      else await configureAdmin(connection, action === 'recover');
    } finally {
      await connection.end();
    }
  }
} catch (error) {
  // Driver messages may include bound values. Print only application errors or a driver code.
  console.error(error.code ? `Database operation failed (${error.code}).` : error.message);
  process.exitCode = 1;
}

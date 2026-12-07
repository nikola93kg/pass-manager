import { readFileSync } from 'node:fs';

export function databaseOptions() {
  const { DB_HOST, DB_PORT = '3306', DB_NAME, DB_USER, DB_PASSWORD, DB_TLS_CA_FILE } = process.env;
  const port = Number(DB_PORT);
  if (!DB_HOST || !DB_NAME || !DB_USER || !DB_PASSWORD || !Number.isInteger(port) ||
      port < 1 || port > 65535) {
    throw new Error('Pass Vault database settings are missing or invalid.');
  }
  if (!['127.0.0.1', 'localhost', '::1'].includes(DB_HOST) && !DB_TLS_CA_FILE) {
    throw new Error('Remote MariaDB requires a trusted TLS CA.');
  }
  return {
    host: DB_HOST,
    port,
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD,
    timezone: 'Z',
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    jsonStrings: true,
    multipleStatements: false,
    connectTimeout: 5000,
    ...(DB_TLS_CA_FILE
      ? { ssl: { ca: readFileSync(DB_TLS_CA_FILE, 'utf8'), rejectUnauthorized: true, verifyIdentity: true } }
      : {}),
  };
}

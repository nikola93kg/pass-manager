import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

const directory = new URL('../db/migrations/', import.meta.url);

const ledger = `CREATE TABLE IF NOT EXISTS pass_schema_migrations (
  version VARCHAR(80) CHARACTER SET ascii NOT NULL PRIMARY KEY,
  checksum CHAR(64) CHARACTER SET ascii NOT NULL,
  applied_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB`;

async function migrationFiles() {
  const files = (await readdir(directory)).filter(name => /^\d{3}_[a-z_]+\.sql$/.test(name)).sort();
  return Promise.all(files.map(async name => {
    const sql = await readFile(new URL(name, directory), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    return { name, sql, checksum };
  }));
}

export function sqlText(text) {
  return `CONVERT(X'${Buffer.from(text, 'utf8').toString('hex')}' USING utf8mb4)`;
}

export function sqlBatch(databaseName, statements, namedLock = false) {
  if (!databaseName) throw new Error('Set DB_NAME to the exact dedicated schema.');
  const lockName = "CONCAT('pass-vault:', LEFT(SHA2(DATABASE(), 256), 48))";
  return `DELIMITER //
BEGIN NOT ATOMIC
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    ${namedLock ? `DO RELEASE_LOCK(${lockName});` : ''}
    RESIGNAL;
  END;
  IF DATABASE() IS NULL OR BINARY DATABASE() <> ${sqlText(databaseName)} THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Incorrect Pass Vault schema';
  END IF;
  ${namedLock ? `IF COALESCE(GET_LOCK(${lockName}, 15), 0) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Could not lock migrations';
  END IF;` : ''}
  ${statements}
  ${namedLock ? `DO RELEASE_LOCK(${lockName});` : ''}
END//
DELIMITER ;
`;
}

export async function migrationBundle(databaseName) {
  const entries = await migrationFiles();
  const supported = entries.map(({ name, checksum }) => `(version = '${name}' AND checksum = '${checksum}')`).join(' OR ');
  return sqlBatch(databaseName, `${ledger};
    IF EXISTS (SELECT 1 FROM pass_schema_migrations WHERE NOT (${supported})) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Pass Vault migration checksum or version differs';
    END IF;
    ${entries.map(({ name, sql, checksum }) => `
    IF NOT EXISTS (SELECT 1 FROM pass_schema_migrations WHERE version = '${name}') THEN
      ${sql}
      INSERT INTO pass_schema_migrations (version, checksum) VALUES ('${name}', '${checksum}');
    END IF;`).join('')}
  `, true);
}

export async function migrate(connection, report = () => {}) {
  const [[{ lock_name: lock }]] = await connection.query(
    "SELECT CONCAT('pass-vault:', LEFT(SHA2(DATABASE(), 256), 48)) AS lock_name"
  );
  const [[{ acquired }]] = await connection.execute('SELECT GET_LOCK(?, 15) AS acquired', [lock]);
  if (acquired !== 1) throw new Error('Could not acquire the Pass Vault migration lock.');

  try {
    await connection.query(ledger);
    const [rows] = await connection.query('SELECT version, checksum FROM pass_schema_migrations');
    const applied = new Map(rows.map(({ version, checksum }) => [version, checksum]));
    const migrations = await migrationFiles();
    for (const [version, checksum] of applied) {
      if (migrations.find(migration => migration.name === version)?.checksum !== checksum) {
        throw new Error(`Applied migration differs from this checkout: ${version}.`);
      }
    }
    for (const { name, sql, checksum } of migrations) {
      if (applied.has(name)) continue;
      // MariaDB commits DDL implicitly. Every shipped statement is repeatable after a partial run.
      for (const statement of sql.split(/;\s*(?:\n|$)/).map(value => value.trim()).filter(Boolean)) {
        await connection.query(statement);
      }
      await connection.execute('INSERT INTO pass_schema_migrations (version, checksum) VALUES (?, ?)', [name, checksum]);
      report(name);
    }
  } finally {
    await connection.execute('SELECT RELEASE_LOCK(?)', [lock]);
  }
}

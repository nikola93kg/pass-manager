import { createPool, type Pool, type PoolConnection } from 'mysql2/promise';
import { drizzle } from 'drizzle-orm/mysql2';
import { databaseOptions } from './options.mjs';

let pool: Pool | undefined;

export function database() {
  return pool ??= createPool({
    ...databaseOptions(),
    connectionLimit: 4,
    queueLimit: 32,
    maxIdle: 2,
    idleTimeout: 60_000,
  });
}

export function queries() {
  return drizzle(database());
}

export async function withTransaction<T>(operation: (tx: PoolConnection) => Promise<T>): Promise<T> {
  const tx = await database().getConnection();
  try {
    await tx.beginTransaction();
    const result = await operation(tx);
    await tx.commit();
    return result;
  } catch (error) {
    try {
      await tx.rollback();
    } catch {
      tx.destroy();
    }
    throw error;
  } finally {
    tx.release();
  }
}

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const [project, source, target, output] = process.argv.slice(2);
const safeIdentifier = /^[a-z][a-z0-9_-]{0,62}$/;
if (![project, source, target].every((value) => safeIdentifier.test(value ?? '')) || source === target || !output) {
  throw new Error('Usage: node scripts/verify-backup.mjs <compose-project> <source-db> <new-restore-db> <private-output>');
}
const key = Buffer.from(process.env.TRIPSPHERE_BACKUP_KEY ?? '', 'hex');
if (key.length !== 32) throw new Error('Set TRIPSPHERE_BACKUP_KEY to 64 hexadecimal characters');

function postgres(args, input) {
  const result = spawnSync('docker', ['compose', '-p', project, 'exec', '-T', 'postgres', ...args], {
    input, maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.toString().trim());
  return result.stdout;
}

const dump = postgres(['pg_dump', '-U', 'tripsphere', '-Fc', source]);
const nonce = randomBytes(12);
const cipher = createCipheriv('aes-256-gcm', key, nonce);
const encrypted = Buffer.concat([cipher.update(dump), cipher.final()]);
mkdirSync(output, { recursive: true });
const file = join(output, source + '-' + Date.now() + '.dump.gcm');
writeFileSync(file, Buffer.concat([nonce, cipher.getAuthTag(), encrypted]), { flag: 'wx', mode: 0o600 });

const stored = readFileSync(file);
const decipher = createDecipheriv('aes-256-gcm', key, stored.subarray(0, 12));
decipher.setAuthTag(stored.subarray(12, 28));
const restoredDump = Buffer.concat([decipher.update(stored.subarray(28)), decipher.final()]);
postgres(['createdb', '-U', 'tripsphere', target]);
postgres(['pg_restore', '-U', 'tripsphere', '--single-transaction', '--exit-on-error', '-d', target], restoredDump);

const integrityQuery = `SELECT collection, count(*), md5(string_agg(key || value::text, ',' ORDER BY key))
FROM booking_runtime_records GROUP BY collection ORDER BY collection;
SELECT count(*), md5(string_agg(row_to_json(a)::text, ',' ORDER BY "bookingKey", "roomNumber"))
FROM booking_room_assignments a;`;
const integrity = (database) => postgres(['psql', '-U', 'tripsphere', '-d', database, '-At', '-c', integrityQuery]);
if (!integrity(source).equals(integrity(target))) throw new Error('Source and restore checksums differ');
console.log(`Encrypted PostgreSQL archive: ${stored.length} bytes. Restored into ${target}.`);
console.log('All runtime record and room-assignment counts and checksums match.');

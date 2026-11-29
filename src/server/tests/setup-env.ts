import { config } from 'dotenv';
import path from 'path';

// Tests use their own database configured in .env.test (see .env.test.example).
config({ path: path.resolve(__dirname, '../.env.test'), override: true });
process.env.NODE_ENV = 'test';

// Safety net: the suite TRUNCATEs tables, so refuse to run against a non-test database.
const url = process.env.DATABASE_URL ?? '';
if (!/test/i.test(new URL(url || 'postgresql://x/none').pathname)) {
  throw new Error(`Refusing to run tests: DATABASE_URL must point to a *test* database (got "${url}")`);
}

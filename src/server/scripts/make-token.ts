/**
 * Dev helper until the Auth module (UC07) issues real tokens.
 * Usage: npm run token -- <userId> [USER|ADMIN]
 */
import 'dotenv/config';
import jwt from 'jsonwebtoken';

const [userId, role = 'USER'] = process.argv.slice(2);
const secret = process.env.JWT_SECRET;

if (!userId || !secret) {
  console.error('Usage: npm run token -- <userId> [USER|ADMIN]   (JWT_SECRET must be set in .env)');
  process.exit(1);
}

console.log(jwt.sign({ sub: userId, role }, secret, { algorithm: 'HS256', expiresIn: '24h' }));

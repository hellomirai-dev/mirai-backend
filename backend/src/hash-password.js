import crypto from 'node:crypto';
const password = process.argv[2];
if (!password || password.length < 8) throw new Error('Pass a password with at least 8 characters');
const salt = crypto.randomBytes(16).toString('hex');
const key = crypto.scryptSync(password, salt, 64).toString('hex');
console.log(`scrypt$${salt}$${key}`);

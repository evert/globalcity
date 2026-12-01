// The server's settings from a .env file at the repo root (.env.example lists them all), loaded before anything
// reads them: index.ts imports this first. Variables already set in the shell win over the file. ENV_FILE names
// another file; ENV_FILE= (empty) reads none (the tests' servers).
import fs from 'node:fs';
import path from 'node:path';

const file = process.env.ENV_FILE ?? path.resolve(import.meta.dirname, '../../.env');
if (file && fs.existsSync(file)) {
  process.loadEnvFile(file);
  console.log(`Settings from ${file}`);
}

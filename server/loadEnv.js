import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../.env');

try {
  process.loadEnvFile?.(envPath);
} catch {
  // .env is optional (e.g. Docker / CI passes env vars directly)
}

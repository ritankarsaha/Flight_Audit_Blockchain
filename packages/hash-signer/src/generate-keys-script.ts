import { KeyManager } from './keys';
import { join } from 'path';

const fixturesDir = join(__dirname, '..', 'fixtures');
const pair = KeyManager.generate();
KeyManager.saveToDisk(pair, fixturesDir);
console.log('Test key pair generated in', fixturesDir);

import * as dotenv from 'dotenv';
import { readFileSync } from 'fs';
import { resolve } from 'path';

dotenv.config();

export const config = {
  port:               parseInt(process.env['PORT'] ?? '3000', 10),
  rpcUrl:             process.env['RPC_URL']              ?? 'http://127.0.0.1:8545',
  contractAddress:    process.env['CONTRACT_ADDRESS']     ?? '',
  deployerPrivateKey: process.env['DEPLOYER_PRIVATE_KEY'] ?? '',
  ipfsMock:           process.env['IPFS_MOCK'] === 'true',
  dronePublicKeyPem:  (() => {
    const path = process.env['DRONE_PUBLIC_KEY_PEM_PATH'];
    if (!path) return '';
    try { return readFileSync(resolve(path), 'utf8'); } catch { return ''; }
  })(),
};

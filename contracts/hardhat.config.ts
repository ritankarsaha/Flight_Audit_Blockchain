import { HardhatUserConfig } from 'hardhat/config';
import '@nomicfoundation/hardhat-toolbox';
import 'hardhat-gas-reporter';
import 'solidity-coverage';
import * as dotenv from 'dotenv';
dotenv.config();

const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.20',
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    hardhat:   { chainId: 31337 },
    localhost: { url: 'http://127.0.0.1:8545', chainId: 31337 },
    mumbai: {
      url:      process.env['MUMBAI_RPC_URL']  ?? '',
      accounts: process.env['DEPLOYER_KEY'] ? [process.env['DEPLOYER_KEY']] : [],
      chainId:  80001,
    },
  },
  gasReporter: {
    enabled:  true,
    currency: 'USD',
    gasPrice: 10,
  },
};

export default config;

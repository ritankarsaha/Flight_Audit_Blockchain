import { createApp } from './app';
import { config }    from './config';

const app = createApp();
app.listen(config.port, () => {
  console.log(`\nDigitalSky Audit API running on port ${config.port}`);
  console.log(`Contract: ${config.contractAddress || '(not configured)'}`);
  console.log(`Network:  ${config.rpcUrl}`);
  console.log(`IPFS:     ${config.ipfsMock ? 'MOCK' : 'Pinata'}`);
});

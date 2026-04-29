import { ethers } from 'hardhat';
import { writeFileSync } from 'fs';
import { join } from 'path';

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log('Deploying with account:', deployer.address);
  console.log('Account balance:', (await ethers.provider.getBalance(deployer.address)).toString());

  const Factory = await ethers.getContractFactory('FlightLogRegistry');
  const contract = await Factory.deploy();
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  console.log('\nFlightLogRegistry deployed to:', address);
  console.log('Network:', (await ethers.provider.getNetwork()).name);

  const deployInfo = {
    contractAddress: address,
    network:         (await ethers.provider.getNetwork()).name,
    chainId:         Number((await ethers.provider.getNetwork()).chainId),
    deployedAt:      new Date().toISOString(),
    deployer:        deployer.address,
  };

  writeFileSync(
    join(__dirname, '..', 'deployment.json'),
    JSON.stringify(deployInfo, null, 2)
  );
  console.log('\nDeployment info saved to contracts/deployment.json');
  console.log('Add this to packages/audit-api/.env:');
  console.log(`CONTRACT_ADDRESS=${address}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

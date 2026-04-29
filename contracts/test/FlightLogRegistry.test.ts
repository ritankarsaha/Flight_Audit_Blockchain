import { ethers } from 'hardhat';
import { expect } from 'chai';
import { loadFixture } from '@nomicfoundation/hardhat-toolbox/network-helpers';



/** Creates a deterministic fake logHash from a seed string */
function fakeHash(seed: string): string {
  const bytes = Buffer.allocUnsafe(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = (seed.charCodeAt(i % seed.length) + i) % 256;
  }
  return '0x' + bytes.toString('hex');
}

/** 256-byte dummy RSA signature (all zeros is fine for contract-level tests) */
const DUMMY_SIG = '0x' + '00'.repeat(256);

interface AnchorArgs {
  logHash:               string;
  signature?:            string;
  paHash?:               string;
  previousLogHash?:      string;
  droneId?:              string;
  pilotId?:              string;
  offChainURI?:          string;
}

function makeArgs(overrides: AnchorArgs) {
  return [
    overrides.logHash,
    overrides.signature    ?? DUMMY_SIG,
    overrides.paHash       ?? fakeHash('default-pa'),
    overrides.previousLogHash ?? ethers.ZeroHash,
    overrides.droneId      ?? 'IN-UIN-TEST-0001',
    overrides.pilotId      ?? 'RPL-TEST-001',
    overrides.offChainURI  ?? 'ipfs://QmTest1234',
  ] as const;
}

// ── fixtures ──────────────────────────────────────────────────────────────────

async function deployFixture() {
  const [owner, other] = await ethers.getSigners();
  const Factory = await ethers.getContractFactory('FlightLogRegistry');
  const contract = await Factory.deploy();
  return { contract, owner, other };
}



describe('FlightLogRegistry', function () {

  describe('Deployment', () => {
    it('sets owner to deployer', async () => {
      const { contract, owner } = await loadFixture(deployFixture);
      expect(await contract.owner()).to.equal(owner.address);
    });

    it('starts with totalFlightsAnchored = 0', async () => {
      const { contract } = await loadFixture(deployFixture);
      expect(await contract.totalFlightsAnchored()).to.equal(0n);
    });
  });


  describe('anchorFlightLog — happy path', () => {
    it('anchors a flight and getFlightRecord returns matching data', async () => {
      const { contract } = await loadFixture(deployFixture);
      const logHash = fakeHash('flight-1');
      await contract.anchorFlightLog(...makeArgs({ logHash }));

      const record = await contract.getFlightRecord(logHash);
      expect(record.logHash).to.equal(logHash);
      expect(record.droneId).to.equal('IN-UIN-TEST-0001');
      expect(record.timestamp).to.be.greaterThan(0n);
    });

    it('emits FlightAnchored event with correct args', async () => {
      const { contract } = await loadFixture(deployFixture);
      const logHash = fakeHash('flight-event');
      await expect(
        contract.anchorFlightLog(...makeArgs({ logHash, droneId: 'IN-UIN-EVENT-01' }))
      )
        .to.emit(contract, 'FlightAnchored')
        .withArgs('IN-UIN-EVENT-01', logHash, await getNextTimestamp());
    });

    it('increments totalFlightsAnchored', async () => {
      const { contract } = await loadFixture(deployFixture);
      await contract.anchorFlightLog(...makeArgs({ logHash: fakeHash('f1') }));
      await contract.anchorFlightLog(...makeArgs({
        logHash: fakeHash('f2'),
        droneId: 'OTHER-DRONE',
      }));
      expect(await contract.totalFlightsAnchored()).to.equal(2n);
    });

    it('droneToLogs contains logHash after anchoring', async () => {
      const { contract } = await loadFixture(deployFixture);
      const logHash = fakeHash('chain-test');
      await contract.anchorFlightLog(...makeArgs({ logHash }));
      const logs = await contract.getFlightsByDrone('IN-UIN-TEST-0001');
      expect(logs).to.include(logHash);
    });

    it('can anchor a second flight with correct previousLogHash', async () => {
      const { contract } = await loadFixture(deployFixture);
      const h1 = fakeHash('h1');
      const h2 = fakeHash('h2');

      await contract.anchorFlightLog(...makeArgs({ logHash: h1 }));
      await contract.anchorFlightLog(...makeArgs({
        logHash: h2,
        previousLogHash: h1,  // must match last anchored logHash
      }));

      const logs = await contract.getFlightsByDrone('IN-UIN-TEST-0001');
      expect(logs).to.deep.equal([h1, h2]);
    });

    it('can anchor flights for two different drones independently', async () => {
      const { contract } = await loadFixture(deployFixture);
      await contract.anchorFlightLog(...makeArgs({ logHash: fakeHash('d1f1'), droneId: 'DRONE-A' }));
      await contract.anchorFlightLog(...makeArgs({ logHash: fakeHash('d2f1'), droneId: 'DRONE-B' }));

      expect(await contract.getDroneFlightCount('DRONE-A')).to.equal(1n);
      expect(await contract.getDroneFlightCount('DRONE-B')).to.equal(1n);
    });
  });

  // ── anchorFlightLog — rejections ─────────────────────────────────────────────
  describe('anchorFlightLog — rejections', () => {
    it('reverts if caller is not owner', async () => {
      const { contract, other } = await loadFixture(deployFixture);
      await expect(
        contract.connect(other).anchorFlightLog(...makeArgs({ logHash: fakeHash('x') }))
      ).to.be.revertedWithCustomError(contract, 'OwnableUnauthorizedAccount');
    });

    it('reverts with "Log already anchored" on duplicate logHash', async () => {
      const { contract } = await loadFixture(deployFixture);
      const logHash = fakeHash('dup');
      await contract.anchorFlightLog(...makeArgs({ logHash }));
      await expect(
        contract.anchorFlightLog(...makeArgs({ logHash }))
      ).to.be.revertedWith('Log already anchored');
    });

    it('reverts with "Invalid log hash" for bytes32(0)', async () => {
      const { contract } = await loadFixture(deployFixture);
      await expect(
        contract.anchorFlightLog(...makeArgs({ logHash: ethers.ZeroHash }))
      ).to.be.revertedWith('Invalid log hash');
    });

    it('reverts with "Invalid drone ID" for empty droneId', async () => {
      const { contract } = await loadFixture(deployFixture);
      await expect(
        contract.anchorFlightLog(...makeArgs({ logHash: fakeHash('empty-drone'), droneId: '' }))
      ).to.be.revertedWith('Invalid drone ID');
    });

    it('reverts with "Chain continuity violation" on wrong previousLogHash', async () => {
      const { contract } = await loadFixture(deployFixture);
      const h1 = fakeHash('c1');
      await contract.anchorFlightLog(...makeArgs({ logHash: h1 }));

      const wrongPrev = fakeHash('completely-wrong');
      await expect(
        contract.anchorFlightLog(...makeArgs({
          logHash:         fakeHash('c2'),
          previousLogHash: wrongPrev,
        }))
      ).to.be.revertedWith('Chain continuity violation');
    });
  });

  // ── verifyFlightChain ────────────────────────────────────────────────────────
  describe('verifyFlightChain', () => {
    it('returns true for a valid chain of 3 flights', async () => {
      const { contract } = await loadFixture(deployFixture);
      const [h1, h2, h3] = [fakeHash('v1'), fakeHash('v2'), fakeHash('v3')];
      const drone = 'VERIFY-DRONE';

      await contract.anchorFlightLog(...makeArgs({ logHash: h1, droneId: drone }));
      await contract.anchorFlightLog(...makeArgs({ logHash: h2, droneId: drone, previousLogHash: h1 }));
      await contract.anchorFlightLog(...makeArgs({ logHash: h3, droneId: drone, previousLogHash: h2 }));

      expect(await contract.verifyFlightChain.staticCall(drone, 0, 3)).to.be.true;
    });

    it('emits ChainVerified(true) for valid chain', async () => {
      const { contract } = await loadFixture(deployFixture);
      const [h1, h2] = [fakeHash('ce1'), fakeHash('ce2')];
      const drone    = 'CHAIN-EVENT-DRONE';

      await contract.anchorFlightLog(...makeArgs({ logHash: h1, droneId: drone }));
      await contract.anchorFlightLog(...makeArgs({ logHash: h2, droneId: drone, previousLogHash: h1 }));

      await expect(contract.verifyFlightChain(drone, 0, 2))
        .to.emit(contract, 'ChainVerified')
        .withArgs(drone, 0n, 2n, true);
    });

    it('verifyFullChain returns true for single-flight drone', async () => {
      const { contract } = await loadFixture(deployFixture);
      const drone = 'SINGLE-FLIGHT-DRONE';
      await contract.anchorFlightLog(...makeArgs({ logHash: fakeHash('sf1'), droneId: drone }));
      expect(await contract.verifyFullChain.staticCall(drone)).to.be.true;
    });

    it('verifyFullChain returns true for zero-flight drone', async () => {
      const { contract } = await loadFixture(deployFixture);
      expect(await contract.verifyFullChain.staticCall('NO-FLIGHTS-DRONE')).to.be.true;
    });
  });
});

// ── utility ───────────────────────────────────────────────────────────────────

async function getNextTimestamp(): Promise<bigint> {
  const block = await ethers.provider.getBlock('latest');
  return BigInt(block!.timestamp + 1);
}

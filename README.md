# Digital Sky × Blockchain — NPNT Flight Audit System

A blockchain-anchored immutable audit layer for India's **Digital Sky (DGCA/NPNT)** drone flight logging system. Drones produce RSA-signed JSON flight logs per the NPNT specification. This system hashes those logs, anchors cryptographic fingerprints on a Polygon-compatible Solidity smart contract, and exposes a REST audit API — making tampering with any flight record detectable and provably impossible.

Built as a college project demonstrating DGCA/NPNT compliance on a local Hardhat chain.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Monorepo Structure](#2-monorepo-structure)
3. [Technology Stack](#3-technology-stack)
4. [The NPNT Pipeline — How It Works](#4-the-npnt-pipeline--how-it-works)
5. [Smart Contract Design](#5-smart-contract-design)
6. [REST API Reference](#6-rest-api-reference)
7. [Prerequisites](#7-prerequisites)
8. [Installation](#8-installation)
9. [Running the System](#9-running-the-system)
10. [Running Tests](#10-running-tests)
11. [Web Demo UI](#11-web-demo-ui)
12. [Bulk Flight Upload](#12-bulk-flight-upload)
13. [Environment Variables](#13-environment-variables)
14. [Package Reference](#14-package-reference)
15. [Security Properties](#15-security-properties)
16. [Known Limitations](#16-known-limitations)

---

## 1. Architecture Overview

```
                          ┌─────────────────────────────────┐
                          │         Drone Hardware           │
                          │  NPNT flight module (simulated)  │
                          └────────────────┬────────────────┘
                                           │ Signed JSON flight log
                                           ▼
                          ┌─────────────────────────────────┐
                          │        Audit REST API            │
                          │    packages/audit-api            │
                          │                                  │
                          │  POST /api/submit                │
                          │   1. Validate Zod schema         │
                          │   2. Verify RSA-2048 signature   │
                          │   3. SHA-256 hash                │
                          │   4. Upload bundle → IPFS        │
                          │   5. Anchor fingerprint on-chain │
                          └────────┬─────────────┬──────────┘
                                   │             │
                          ┌────────▼──────┐  ┌──▼─────────────────┐
                          │  IPFS / Mock  │  │  FlightLogRegistry  │
                          │  (full JSON)  │  │  Solidity contract  │
                          │  ipfs://CID   │  │  (fingerprint only) │
                          └───────────────┘  └────────────────────┘
```

**Design principle:** Only the 32-byte SHA-256 fingerprint lives on-chain. The full flight log JSON is stored off-chain (IPFS). This keeps gas costs minimal while making any mutation of the log detectable — the on-chain hash will no longer match.

---

## 2. Monorepo Structure

```
digitalsky-blockchain/
├── package.json                    ← root (pnpm workspaces)
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── .env.example
│
├── packages/
│   ├── types/                      ← Shared TypeScript interfaces
│   │   └── src/index.ts            ← FlightLog, LogEntry, FlightRecord, GeneratorConfig …
│   │
│   ├── log-generator/              ← NPNT-compliant flight log generator
│   │   └── src/
│   │       ├── generator.ts        ← FlightLogGenerator class
│   │       └── crc.ts              ← CRC-16/CCITT-FALSE checksum
│   │
│   ├── hash-signer/                ← Serialize → Hash → Sign pipeline
│   │   ├── src/
│   │   │   ├── serialize.ts        ← Deterministic field-ordered JSON
│   │   │   ├── hash.ts             ← SHA-256, hexToBytes32
│   │   │   ├── keys.ts             ← RSA-2048 key generation / sign / verify
│   │   │   └── pipeline.ts         ← processFlightLog / verifyFlightLog
│   │   └── fixtures/
│   │       ├── private.pem         ← Test RSA private key
│   │       └── public.pem          ← Test RSA public key
│   │
│   ├── chain-anchor/               ← ethers.js v6 contract wrapper
│   │   └── src/index.ts            ← FlightLogRegistryClient
│   │
│   └── audit-api/                  ← Express REST API (main service)
│       ├── src/
│       │   ├── server.ts           ← Entry point
│       │   ├── app.ts              ← Express app factory
│       │   ├── config.ts           ← dotenv config
│       │   ├── blockchain.ts       ← Singleton provider / NonceManager / client
│       │   ├── ipfs.ts             ← IPFS upload (real or mock)
│       │   ├── schemas.ts          ← Zod validation schemas
│       │   ├── middleware.ts        ← Request logger, error handler
│       │   └── routes/
│       │       ├── submit.ts       ← POST /api/submit
│       │       ├── query.ts        ← GET /api/verify, /api/drone, /api/chain, /api/stats
│       │       └── demo.ts         ← POST /api/demo/submit, POST /api/demo/bulk
│       ├── public/
│       │   ├── demo.html           ← Web demo UI (5-tab SPA)
│       │   └── sample-flights.json ← 10-flight bulk upload example
│       └── test/
│           └── e2e/
│               ├── full-flow.test.ts
│               └── helpers.ts
│
└── contracts/                      ← Solidity + Hardhat
    ├── hardhat.config.ts
    ├── contracts/
    │   └── FlightLogRegistry.sol   ← Core smart contract
    ├── scripts/
    │   └── deploy.ts               ← Deployment script
    └── test/
        └── FlightLogRegistry.test.ts
```

---

## 3. Technology Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Runtime | Node.js | 20.x LTS |
| Package manager | pnpm (workspaces) | 8.x |
| Language | TypeScript (strict) | 5.3.x |
| Test runner | Vitest | 1.x |
| Smart contract language | Solidity | 0.8.20 |
| Contract framework | Hardhat | 2.19.x |
| Contract library | OpenZeppelin Contracts | 5.x |
| Blockchain client | ethers.js | 6.x |
| API framework | Express | 4.x |
| Validation | Zod | 3.x |
| Hashing | Node.js `crypto` (SHA-256) | built-in |
| Signing | Node.js `crypto` (RSA-2048 SHA256withRSA) | built-in |
| Checksum | CRC-16/CCITT-FALSE | custom implementation |
| Off-chain storage | IPFS (mocked in dev/test) | — |

---

## 4. The NPNT Pipeline — How It Works

### Step 1 — Generate a NPNT-compliant flight log

The `FlightLogGenerator` class produces a JSON document matching the Digital Sky Signed Flight Log schema:

```json
{
  "flightLog": {
    "permissionArtefact": "pa-blr-survey-2026",
    "previousLogHash": "",
    "logEntries": [
      { "entryType": "TAKEOFF/ARM",  "timeStamp": 1777446000, "longitude": 77.5946, "latitude": 12.9716, "altitude": 920.0, "crc": 4182 },
      { "entryType": "HEARTBEAT",    "timeStamp": 1777446030, "longitude": 77.5949, "latitude": 12.9719, "altitude": 950.0, "crc": 3901 },
      { "entryType": "LAND/DISARM",  "timeStamp": 1777446180, "longitude": 77.5947, "latitude": 12.9717, "altitude": 920.0, "crc": 4105 }
    ]
  },
  "signature": "<base64 RSA signature>"
}
```

Each entry contains:
- **GPS coordinates** — latitude, longitude (decimal degrees), altitude (metres ASL)
- **Unix timestamp** — integer seconds, no milliseconds
- **CRC-16/CCITT-FALSE checksum** — computed over `entryType + timeStamp + longitude + latitude + altitude`

### Step 2 — Deterministic serialization and SHA-256 hash

Serialization enforces an exact field order (NPNT spec requirement):

```
flightLog level : permissionArtefact → previousLogHash → logEntries
each logEntry   : entryType → timeStamp → longitude → latitude → altitude → crc
```

The resulting minified JSON string is SHA-256 hashed to produce a 64-character hex **logHash** — the permanent fingerprint of this flight.

### Step 3 — RSA-2048 signature

The drone signs the minified `flightLog` JSON body using its RSA-2048 private key (SHA256withRSA). The base64-encoded signature is attached to the document as `signature`.

### Step 4 — IPFS upload

The full signed flight log (plus metadata) is packaged and uploaded to IPFS. The content identifier (CID) is stored on-chain as `offChainURI = "ipfs://<CID>"`.

In development and testing, `IPFS_MOCK=true` skips the real upload and returns a deterministic mock CID.

### Step 5 — On-chain anchoring

Only the cryptographic fingerprint is written to the `FlightLogRegistry` Solidity contract:

```
logHash                → SHA-256 of minified flightLog JSON (primary key)
signature              → raw 256-byte RSA signature (proof of drone origin)
permissionArtefactHash → SHA-256 of permissionArtefact string
previousLogHash        → logHash of the previous flight (bytes32(0) for genesis)
droneId                → DGCA Unique Identification Number
pilotId                → Remote Pilot Licence number
timestamp              → block.timestamp at time of anchoring
offChainURI            → "ipfs://<CID>"
```

### Step 6 — Chain continuity

Every flight after the first sets `previousLogHash` in the `flightLog` body to the **64-char hex logHash** of the previous flight for that drone. The contract enforces this linkage — you cannot anchor flight N unless flight N-1's logHash is already on-chain and matches the `previousLogHash` field. Any gap or reordering of flight records is immediately detectable.

---

## 5. Smart Contract Design

**File:** `contracts/contracts/FlightLogRegistry.sol`

Inherits `Ownable` (only the backend/owner can anchor) and `ReentrancyGuard`.

### Key functions

| Function | Description |
|----------|-------------|
| `anchorFlightLog(...)` | Anchors one flight. Enforces: non-zero hash, non-empty droneId, no duplicate logHash, correct previousLogHash chain link. Emits `FlightAnchored`. |
| `getFlightRecord(bytes32 logHash)` | Returns the full `FlightRecord` struct for a given hash. |
| `getFlightsByDrone(string droneId)` | Returns the ordered array of logHashes for a drone. |
| `verifyFlightChain(string, uint256, uint256)` | Verifies chain continuity for a range of drone flights. |
| `verifyFullChain(string droneId)` | Verifies the entire chain for a drone. Emits `ChainVerified`. |
| `totalFlightsAnchored` | Public counter of all anchored flights. |

### Events

```solidity
event FlightAnchored(string indexed droneId, bytes32 indexed logHash, uint256 timestamp);
event ChainVerified(string droneId, uint256 startIndex, uint256 endIndex, bool valid);
```

### Security guards in `anchorFlightLog`

```
require(logHash != bytes32(0))                                   // no zero hash
require(bytes(droneId).length > 0)                               // no empty droneId
require(records[logHash].timestamp == 0)                         // no duplicate
require(previousLogHash == bytes32(0) || lastHash == prevHash)   // chain continuity
```

---

## 6. REST API Reference

Base URL: `http://localhost:3000`

### `POST /api/submit` — Anchor a signed flight log

Submit a drone-signed flight log for RSA verification and on-chain anchoring.

**Request body:**
```json
{
  "signedFlightLog": {
    "flightLog": {
      "permissionArtefact": "pa-blr-survey-2026",
      "previousLogHash": "",
      "logEntries": [...]
    },
    "signature": "<base64 RSA signature>"
  },
  "droneId":           "IN-UIN-KA-0101",
  "pilotId":           "RPL-KA-2024-001",
  "dronePublicKeyPem": "-----BEGIN PUBLIC KEY-----\n..."
}
```

**Response `201`:**
```json
{
  "txHash":      "0xabc...",
  "logHash":     "255456d7b0...",
  "ipfsCid":     "QmXyz...",
  "blockNumber": 42,
  "timestamp":   "2026-04-29T12:00:00.000Z"
}
```

**Error codes:**

| HTTP | `code` | Meaning |
|------|--------|---------|
| 400 | `VALIDATION_ERROR` | Missing or invalid fields (Zod) |
| 400 | `INVALID_SIGNATURE` | RSA signature does not match the public key |
| 409 | `DUPLICATE_LOG` | This logHash is already anchored on-chain |
| 502 | `IPFS_ERROR` | Off-chain upload failed |
| 500 | `CHAIN_ERROR` | Blockchain transaction failed |

---

### `GET /api/verify/:logHash` — Verify a log by its hash

**Params:** `logHash` — 64-char hex string (with or without `0x` prefix)

**Response `200`:**
```json
{
  "valid":           true,
  "logHash":         "255456d7...",
  "recomputedHash":  "255456d7...",
  "hashesMatch":     true,
  "offChainFetched": false,
  "onChainRecord": {
    "logHash":                "0x255456d7...",
    "signature":              "<base64>",
    "permissionArtefactHash": "0x8f4e95...",
    "previousLogHash":        "0x000000...",
    "droneId":                "IN-UIN-KA-0101",
    "pilotId":                "RPL-KA-2024-001",
    "timestamp":              1777446697,
    "offChainURI":            "ipfs://Qm..."
  }
}
```

---

### `GET /api/drone/:droneId/logs` — Get all flights for a drone

**Response `200`:**
```json
{
  "droneId":      "IN-UIN-KA-0101",
  "totalFlights": 3,
  "flights":      [ /* FlightRecord[] sorted by timestamp */ ]
}
```

---

### `GET /api/chain/:droneId/verify` — Verify chain integrity

Walks the entire on-chain flight history for a drone and checks every `previousLogHash` link.

**Response `200`:**
```json
{
  "droneId":      "IN-UIN-KA-0101",
  "chainValid":   true,
  "totalFlights": 3,
  "flights":      [ /* FlightRecord[] */ ]
}
```

`chainValid: false` means a gap, duplicate, or tampered hash was detected.

---

### `GET /api/stats` — System statistics

**Response `200`:**
```json
{
  "totalFlightsAnchored": 42,
  "contractAddress":      "0x59b670e9...",
  "network":              "http://127.0.0.1:8545"
}
```

---

### `GET /health` — Health check

```json
{ "status": "ok", "ts": "2026-04-29T12:00:00.000Z" }
```

---

### `POST /api/demo/submit` — Generate and anchor a demo flight

Auto-generates an NPNT flight log, signs it with the fixture RSA key, and anchors it. Successive calls for the same `droneId` are automatically chained.

**Request body (all optional, defaults shown):**
```json
{
  "droneId":               "IN-UIN-DEMO-001",
  "pilotId":               "RPL-DEMO-001",
  "permissionArtefactId":  "pa-demo-2026",
  "startLat":              12.9716,
  "startLon":              77.5946,
  "startAlt":              920,
  "waypointCount":         4,
  "flightDurationSeconds": 180
}
```

**Response `201`:**
```json
{
  "txHash":        "0xabc...",
  "logHash":       "255456...",
  "ipfsCid":       "QmMock...",
  "blockNumber":   37,
  "timestamp":     "2026-04-29T12:00:00.000Z",
  "droneId":       "IN-UIN-DEMO-001",
  "pilotId":       "RPL-DEMO-001",
  "takeoffCoords": { "lat": 12.9716, "lon": 77.5946, "alt": 920 },
  "landCoords":    { "lat": 12.9718, "lon": 77.5949, "alt": 920 },
  "waypointCount": 4
}
```

---

### `POST /api/demo/bulk` — Batch anchor multiple flights

Processes an array of flight configs sequentially. Flights sharing the same `droneId` are automatically chained. Supports up to **200 flights per request**.

**Request body:**
```json
{
  "flights": [
    {
      "droneId":               "IN-UIN-KA-0101",
      "pilotId":               "RPL-KA-2024-001",
      "permissionArtefactId":  "pa-blr-survey-2026",
      "startLat":              12.9716,
      "startLon":              77.5946,
      "startAlt":              920,
      "waypointCount":         6,
      "flightDurationSeconds": 240,
      "note":                  "Optional description — not stored on-chain"
    }
  ]
}
```

**Response `200`:**
```json
{
  "total":    10,
  "anchored": 9,
  "failed":   1,
  "results": [
    {
      "index":       0,
      "status":      "anchored",
      "droneId":     "IN-UIN-KA-0101",
      "logHash":     "255456...",
      "txHash":      "0xabc...",
      "blockNumber": 37,
      "takeoffCoords": { "lat": 12.9716, "lon": 77.5946, "alt": 920 }
    },
    {
      "index":   1,
      "status":  "failed",
      "droneId": "IN-UIN-XX-0000",
      "error":   "Missing required field: pilotId",
      "code":    "VALIDATION_ERROR"
    }
  ]
}
```

Failed entries do not abort the batch — processing continues for remaining flights.

---

## 7. Prerequisites

- **Node.js** 20.x LTS — [nodejs.org](https://nodejs.org)
- **pnpm** 8.x — `npm install -g pnpm`
- Two open terminals (Hardhat node + API server)

---

## 8. Installation

```bash
# Clone / navigate to the project root
cd /path/to/digitalsky-blockchain

# Install all workspace dependencies
pnpm install

# Install Hardhat contract dependencies separately
cd contracts && npm install && cd ..

# Build all TypeScript packages
pnpm build
```

---

## 9. Running the System

You need **two terminal windows** running simultaneously.

### Terminal 1 — Start the local blockchain (Hardhat node)

```bash
cd contracts
npx hardhat node
```

You should see:
```
Started HTTP and WebSocket JSON-RPC server at http://127.0.0.1:8545/

Accounts
========
Account #0: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 (10000 ETH)
Private Key: 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
...
```

Leave this running. Do not close it.

### Terminal 2 — Deploy the smart contract

```bash
cd contracts
npx hardhat run scripts/deploy.ts --network localhost
```

Expected output:
```
FlightLogRegistry deployed to: 0x5FbDB2315678afecb367f032d93F642f64180aa3
```

Copy this address into `packages/audit-api/.env`:
```
CONTRACT_ADDRESS=0x5FbDB2315678afecb367f032d93F642f64180aa3
```

> **Note:** The `.env` already has an address from a previous deployment. If you restarted the Hardhat node, you must redeploy and update this value — the node resets all state on restart.

### Terminal 2 — Start the API server

```bash
cd packages/audit-api
pnpm dev
```

Expected output:
```
Digital Sky Audit API running on port 3000
```

### Verify everything is working

```bash
curl http://localhost:3000/health
# → {"status":"ok","ts":"2026-04-29T12:00:00.000Z"}

curl http://localhost:3000/api/stats
# → {"totalFlightsAnchored":0,"contractAddress":"0x...","network":"http://127.0.0.1:8545"}
```

### Open the web demo

Navigate to `http://localhost:3000` in your browser.

---

## 10. Running Tests

### All unit tests (from root)

```bash
pnpm test
```

Runs unit tests for `log-generator`, `hash-signer`, and `audit-api`. Does **not** require the Hardhat node.

Expected: **40 tests passing**

| Package | Tests | What they cover |
|---------|-------|----------------|
| `log-generator` | 11 | CRC-16 correctness, NPNT field order, chain generation |
| `hash-signer` | 23 | Serialization determinism, SHA-256, RSA key gen, sign/verify |
| `audit-api` | 6 | Route validation, signature rejection, IPFS mock, stats |

### Contract tests (Hardhat — uses in-process network)

```bash
cd contracts
npx hardhat test
```

Expected: **17 tests passing**

Covers: anchor a flight, duplicate rejection, chain continuity enforcement, `verifyFullChain`, access control.

> These run against Hardhat's built-in in-process network — the node in Terminal 1 is **not** needed.

### End-to-end integration tests (requires Hardhat node running)

```bash
# Make sure Terminal 1 Hardhat node is running first
cd packages/audit-api
pnpm test:e2e
```

Expected: **8 tests passing**

| Test | What it proves |
|------|---------------|
| `GET /health` returns 200 | Server is up |
| `POST /api/submit` anchors and returns logHash + txHash | Full submit pipeline |
| `GET /api/verify/:logHash` returns the on-chain record | Verify lookup works |
| `GET /api/drone/:droneId/logs` shows 1 flight | Drone history works |
| Chain of 3 flights → `chainValid: true` | Chain continuity enforced |
| Same log submitted twice → 409 `DUPLICATE_LOG` | Replay prevention works |
| Wrong key → 400 `INVALID_SIGNATURE` | Signature validation works |
| `GET /api/stats` returns positive count | Stats endpoint works |

### Run all tests in one shot

```bash
# Unit + API tests (no Hardhat node needed)
pnpm test

# Contract tests
cd contracts && npx hardhat test && cd ..

# E2E tests (Hardhat node must be running)
cd packages/audit-api && pnpm test:e2e
```

---

## 11. Web Demo UI

With the API server running, open `http://localhost:3000` for a 5-tab interactive demo.

### Submit Flight tab

Fill in:
- **Drone UIN** — DGCA Unique Identification Number (e.g. `IN-UIN-KA-0101`)
- **Pilot RPL** — Remote Pilot Licence number
- **Permission Artefact ID** — issued by Digital Sky for the flight zone
- **Latitude / Longitude** — decimal degrees; use the quick presets (Bengaluru, Delhi, Mumbai…)
- **Altitude** — metres above sea level
- **Waypoints / Duration** — optional, under "Flight parameters"

Click **Generate & Anchor Flight**. The log hash auto-fills the Verify, History, and Chain tabs.

### Bulk Upload tab

Paste a JSON payload or click **Load sample-flights.json** to populate 10 ready-made Indian drone flights. Click **Anchor All Flights** to anchor them sequentially with live progress.

### Verify Log tab

Paste any 64-char logHash to query the contract and see the full on-chain record.

### Drone History tab

Enter a Drone UIN to see its full ordered flight history as a visual chain diagram.

### Chain Integrity tab

Enter a Drone UIN to walk the entire on-chain history and verify every `previousLogHash` link.

---

## 12. Bulk Flight Upload

The bulk endpoint accepts up to 200 flights in a single JSON payload. Download the sample file to see the full format:

```
http://localhost:3000/sample-flights.json
```

Or use it directly in the Bulk Upload tab — click **Load sample-flights.json**.

### JSON schema

```json
{
  "flights": [
    {
      "droneId":               "IN-UIN-KA-0101",      // required — DGCA UIN
      "pilotId":               "RPL-KA-2024-001",     // required — RPL number
      "permissionArtefactId":  "pa-blr-survey-2026",  // required — PA ID from Digital Sky
      "startLat":              12.9716,               // optional — decimal degrees N
      "startLon":              77.5946,               // optional — decimal degrees E
      "startAlt":              920,                   // optional — metres ASL
      "waypointCount":         6,                     // optional — HEARTBEAT count (default 4)
      "flightDurationSeconds": 240,                   // optional — seconds (default 180)
      "note":                  "Human description"    // optional — not stored on-chain
    }
  ]
}
```

### Automatic chaining

If multiple flights in the batch share the same `droneId`, they are automatically chained — each flight's `previousLogHash` is set to the `logHash` of the previous flight for that drone from the current session. This is the same behaviour as calling `/api/demo/submit` multiple times.

### Sending via curl

```bash
curl -X POST http://localhost:3000/api/demo/bulk \
  -H "Content-Type: application/json" \
  -d @packages/audit-api/public/sample-flights.json
```

---

## 13. Environment Variables

File: `packages/audit-api/.env` (copy from `.env.example`)

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | API server port | `3000` |
| `RPC_URL` | Hardhat JSON-RPC endpoint | `http://127.0.0.1:8545` |
| `CONTRACT_ADDRESS` | Deployed `FlightLogRegistry` address | *(set after deploy)* |
| `DEPLOYER_PRIVATE_KEY` | Private key used to sign transactions | Hardhat account #0 |
| `DRONE_PUBLIC_KEY_PEM_PATH` | Path to RSA public key for signature verification | `../../hash-signer/fixtures/public.pem` |
| `IPFS_MOCK` | `true` skips real IPFS upload and returns a mock CID | `true` |

---

## 14. Package Reference

### `@ds-blockchain/types`

Pure TypeScript interfaces shared by all packages. No runtime code.

Key types: `FlightLog`, `LogEntry`, `SignedFlightLog`, `FlightRecord`, `GeneratorConfig`, `AnchorResult`

### `@ds-blockchain/log-generator`

```typescript
import { FlightLogGenerator } from '@ds-blockchain/log-generator';

const gen = new FlightLogGenerator({
  permissionArtefactId: 'pa-blr-survey-2026',
  previousLogHash:      '',           // empty string for first flight
  droneId:              'IN-UIN-KA-0101',
  pilotId:              'RPL-KA-2024-001',
  startLat:             12.9716,      // Bengaluru
  startLon:             77.5946,
  startAlt:             920,
  waypointCount:        6,
  flightDurationSeconds: 240,
});

const flightLog = gen.generateLog();  // FlightLog
```

### `@ds-blockchain/hash-signer`

```typescript
import { KeyManager, processFlightLog, verifyFlightLog, serialize, hashLog } from '@ds-blockchain/hash-signer';

// Generate keys
const keys = KeyManager.generate();            // { privateKeyPem, publicKeyPem }
KeyManager.saveToDisk(keys, './fixtures');
const loaded = KeyManager.loadFromDisk('./fixtures');

// Sign a flight log
const { signedLog, logHash, serialized } = processFlightLog(flightLog, keys.privateKeyPem);
// signedLog.signature → base64 RSA signature
// logHash             → 64-char hex SHA-256

// Verify
const { valid, reason } = verifyFlightLog(signedLog, keys.publicKeyPem);
```

### `@ds-blockchain/chain-anchor`

```typescript
import { FlightLogRegistryClient } from '@ds-blockchain/chain-anchor';

const client = new FlightLogRegistryClient(contractAddress, signerOrNonceManager);

await client.anchorFlightLog({ logHash, signatureBytes, permissionArtefactHash, previousLogHash, droneId, pilotId, offChainURI });
const record = await client.getFlightRecord(bytes32Hash);
const hashes = await client.getFlightsByDrone(droneId);
const valid  = await client.verifyFullChain(droneId);
const total  = await client.getTotalFlights();
```

---

## 15. Security Properties

| Property | Mechanism |
|----------|-----------|
| **Immutability** | Once written to the Solidity contract, a flight record cannot be modified or deleted — blockchain state is append-only |
| **Uniqueness** | `require(records[logHash].timestamp == 0)` — every logHash can exist exactly once on-chain (replay attack prevention) |
| **Authenticity** | RSA-2048 SHA256withRSA signature verified at the API layer before any blockchain write |
| **Chain continuity** | `previousLogHash` linkage enforced in the contract — any gap in the flight sequence is impossible to hide |
| **Tamper detection** | Mutating any field in the original flight log produces a different SHA-256 hash, which will not match the on-chain record |
| **Determinism** | Serialization enforces an exact field order — the same log always produces the same hash, independent of JSON parser behaviour |
| **Nonce safety** | Production `ethers.NonceManager` wrapper prevents duplicate nonces on rapid sequential transactions |
| **No stack traces** | All API error handlers strip internal details before sending to the client |

---

## 16. Known Limitations

- **IPFS is mocked** (`IPFS_MOCK=true`). Real IPFS/Pinata integration is implemented in `ipfs.ts` but requires a Pinata JWT in `.env` and `IPFS_MOCK=false`.
- **Single trusted signer** — the API server uses one Hardhat key to anchor all flights. A production system would use per-drone keys submitted in the request, verified against a registry.
- **Hardhat only** — the local node resets completely on restart, clearing all on-chain state. Deploying to a persistent testnet (Polygon Amoy) requires updating `RPC_URL`, `CONTRACT_ADDRESS`, and a funded wallet.
- **No authentication** — the API has no auth layer. Any caller can submit a flight as long as they provide a valid signed log and public key.
- **In-memory chaining state** — the `prevHashes` map in `demo.ts` is stored in server memory and resets on restart. The raw `/api/submit` endpoint relies on the caller supplying the correct `previousLogHash` in the flight log body.

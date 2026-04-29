// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title FlightLogRegistry
 * @notice Immutable on-chain anchor for NPNT-compliant Digital Sky flight logs.
 *
 * Architecture: Only cryptographic fingerprints are stored on-chain.
 * Full flight log JSON and ZIP bundles are stored off-chain (IPFS).
 * This contract enforces:
 *   1. Duplicate log rejection (each logHash is globally unique)
 *   2. Hash chain continuity per drone (previousLogHash must match last anchored)
 *   3. Access control (only the trusted backend/owner can anchor)
 */
contract FlightLogRegistry is Ownable, ReentrancyGuard {

    // ── Structs ───────────────────────────────────────────────────────────────

    /**
     * @notice On-chain record for a single NPNT flight log.
     * @dev Mirrors the TypeScript FlightRecord interface in packages/types.
     */
    struct FlightRecord {
        bytes32 logHash;                 // SHA-256 of minified flightLog JSON (primary key)
        bytes   signature;               // SHA256withRSA signature — proof of drone origin
        bytes32 permissionArtefactHash;  // SHA-256 of permissionArtefact string
        bytes32 previousLogHash;         // SHA-256 chain link (bytes32(0) for first flight)
        string  droneId;                 // DGCA Unique Identification Number
        string  pilotId;                 // Remote Pilot Licence number
        uint256 timestamp;               // block.timestamp at time of anchoring
        string  offChainURI;             // IPFS CID URI: "ipfs://<CID>"
    }

    // ── State ─────────────────────────────────────────────────────────────────

    /// @notice All anchored records, keyed by logHash
    mapping(bytes32 => FlightRecord) public records;

    /// @notice Ordered flight log hashes per drone (chronological)
    mapping(string => bytes32[]) public droneToLogs;

    /// @notice Flight log hashes grouped by permission artefact hash
    mapping(bytes32 => bytes32[]) public paToLogs;

    /// @notice Total number of flights anchored across all drones
    uint256 public totalFlightsAnchored;

    // ── Events ────────────────────────────────────────────────────────────────

    /**
     * @notice Emitted when a flight log is successfully anchored.
     * @param droneId   The DGCA UIN of the drone
     * @param logHash   SHA-256 fingerprint of the flight log
     * @param timestamp block.timestamp at anchoring
     */
    event FlightAnchored(
        string  indexed droneId,
        bytes32 indexed logHash,
        uint256         timestamp
    );

    /**
     * @notice Emitted after a chain verification check.
     * @param droneId     The drone whose chain was verified
     * @param startIndex  Inclusive start index in droneToLogs
     * @param endIndex    Exclusive end index in droneToLogs
     * @param valid       True if the entire range is properly chained
     */
    event ChainVerified(
        string  droneId,
        uint256 startIndex,
        uint256 endIndex,
        bool    valid
    );

    // ── Constructor ───────────────────────────────────────────────────────────

    constructor() Ownable(msg.sender) {}

    // ── Write Functions ───────────────────────────────────────────────────────

    /**
     * @notice Anchors a signed Digital Sky flight log on-chain.
     *
     * @dev Only the owner (the trusted audit API backend) can call this.
     *      Enforces:
     *        - logHash is non-zero
     *        - droneId is non-empty
     *        - No duplicate logHash (replay prevention)
     *        - Chain continuity: if drone has prior flights, previousLogHash must
     *          equal the last anchored logHash for this drone
     *
     * @param logHash               SHA-256 of minified flightLog JSON, as bytes32
     * @param signature             Raw SHA256withRSA signature bytes (256 bytes for RSA-2048)
     * @param permissionArtefactHash SHA-256 of the permissionArtefact string
     * @param previousLogHash       SHA-256 chain link (bytes32(0) for first flight)
     * @param droneId               DGCA UIN
     * @param pilotId               Remote Pilot Licence number
     * @param offChainURI           IPFS URI of the full log bundle: "ipfs://<CID>"
     */
    function anchorFlightLog(
        bytes32 logHash,
        bytes   calldata signature,
        bytes32 permissionArtefactHash,
        bytes32 previousLogHash,
        string  calldata droneId,
        string  calldata pilotId,
        string  calldata offChainURI
    ) external onlyOwner nonReentrant {
        // ── Validation ────────────────────────────────────────────────────────
        require(logHash != bytes32(0),           "Invalid log hash");
        require(bytes(droneId).length > 0,       "Invalid drone ID");
        require(records[logHash].timestamp == 0, "Log already anchored");

        // ── Chain continuity check ────────────────────────────────────────────
        bytes32[] storage droneLogs = droneToLogs[droneId];
        if (droneLogs.length > 0 && previousLogHash != bytes32(0)) {
            bytes32 lastHash = droneLogs[droneLogs.length - 1];
            require(
                records[lastHash].logHash == previousLogHash,
                "Chain continuity violation"
            );
        }

        // ── Store ─────────────────────────────────────────────────────────────
        records[logHash] = FlightRecord({
            logHash:                logHash,
            signature:              signature,
            permissionArtefactHash: permissionArtefactHash,
            previousLogHash:        previousLogHash,
            droneId:                droneId,
            pilotId:                pilotId,
            timestamp:              block.timestamp,
            offChainURI:            offChainURI
        });

        droneLogs.push(logHash);
        paToLogs[permissionArtefactHash].push(logHash);
        totalFlightsAnchored++;

        emit FlightAnchored(droneId, logHash, block.timestamp);
    }

    // ── Read Functions ────────────────────────────────────────────────────────

    /**
     * @notice Returns the FlightRecord for a given logHash.
     * @dev Returns a zero-value struct (timestamp == 0) if not found.
     */
    function getFlightRecord(bytes32 logHash)
        external view returns (FlightRecord memory)
    {
        return records[logHash];
    }

    /**
     * @notice Returns all logHashes anchored for a given drone, in order.
     */
    function getFlightsByDrone(string calldata droneId)
        external view returns (bytes32[] memory)
    {
        return droneToLogs[droneId];
    }

    /**
     * @notice Returns the number of flights anchored for a given drone.
     */
    function getDroneFlightCount(string calldata droneId)
        external view returns (uint256)
    {
        return droneToLogs[droneId].length;
    }

    /**
     * @notice Returns all logHashes under a given permission artefact.
     */
    function getFlightsByPA(bytes32 paHash)
        external view returns (bytes32[] memory)
    {
        return paToLogs[paHash];
    }

    // ── Chain Verification ────────────────────────────────────────────────────

    /**
     * @notice Verifies hash chain continuity for a range of a drone's flights.
     *
     * @dev For each consecutive pair (i, i+1) in [startIndex, endIndex),
     *      checks that records[i+1].previousLogHash == records[i].logHash.
     *      Emits ChainVerified with the result.
     *
     * @param droneId     The drone to check
     * @param startIndex  Inclusive start (0-based)
     * @param endIndex    Exclusive end; must be <= droneToLogs[droneId].length
     * @return valid      True if all consecutive pairs are correctly chained
     */
    function verifyFlightChain(
        string  calldata droneId,
        uint256 startIndex,
        uint256 endIndex
    ) external returns (bool valid) {
        bytes32[] storage logs = droneToLogs[droneId];
        require(startIndex < endIndex,        "startIndex must be < endIndex");
        require(endIndex <= logs.length,      "endIndex out of range");

        for (uint256 i = startIndex; i < endIndex - 1; i++) {
            FlightRecord storage curr = records[logs[i]];
            FlightRecord storage next = records[logs[i + 1]];
            if (next.previousLogHash != curr.logHash) {
                emit ChainVerified(droneId, startIndex, endIndex, false);
                return false;
            }
        }

        emit ChainVerified(droneId, startIndex, endIndex, true);
        return true;
    }

    /**
     * @notice Verifies the entire flight chain for a drone.
     * @return valid  True if all flights are correctly chained; also true
     *               for drones with 0 or 1 flight (trivially valid).
     */
    function verifyFullChain(string calldata droneId)
        external returns (bool valid)
    {
        uint256 count = droneToLogs[droneId].length;
        if (count <= 1) {
            emit ChainVerified(droneId, 0, count, true);
            return true;
        }
        return this.verifyFlightChain(droneId, 0, count);
    }
}

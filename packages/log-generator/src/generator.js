"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FlightLogGenerator = void 0;
const crc_1 = require("./crc");
const DEFAULTS = {
    startLat: 12.9716,
    startLon: 77.5946,
    startAlt: 0,
    flightDurationSeconds: 300,
    waypointCount: 8,
    heartbeatIntervalSeconds: 30,
};
/**
 * Generates NPNT-compliant Digital Sky flight logs with realistic GPS waypoints.
 * Supports both single-flight and chained multi-flight generation.
 */
class FlightLogGenerator {
    config;
    constructor(config) {
        this.config = { ...DEFAULTS, ...config };
    }
    /**
     * Generates a single complete flight log.
     * Includes TAKEOFF/ARM, waypointCount HEARTBEAT entries, and LAND/DISARM.
     */
    generateLog() {
        const startTime = Math.floor(Date.now() / 1000);
        const interval = this.config.heartbeatIntervalSeconds;
        const entries = [];
        // --- TAKEOFF/ARM ---
        const takeoffEntry = {
            entryType: 'TAKEOFF/ARM',
            timeStamp: startTime,
            longitude: round6(this.config.startLon),
            latitude: round6(this.config.startLat),
            altitude: round4(this.config.startAlt),
        };
        entries.push({ ...takeoffEntry, crc: (0, crc_1.computeCRC16)(takeoffEntry) });
        // --- HEARTBEAT waypoints ---
        let lat = this.config.startLat;
        let lon = this.config.startLon;
        for (let i = 1; i <= this.config.waypointCount; i++) {
            lat += smallRandom();
            lon += smallRandom();
            const alt = round4(this.config.startAlt + 30 + Math.sin((i / this.config.waypointCount) * Math.PI) * 20);
            const e = {
                entryType: 'HEARTBEAT',
                timeStamp: startTime + i * interval,
                longitude: round6(lon),
                latitude: round6(lat),
                altitude: alt,
            };
            entries.push({ ...e, crc: (0, crc_1.computeCRC16)(e) });
        }
        // --- LAND/DISARM ---
        const landTime = startTime + this.config.flightDurationSeconds;
        const landEntry = {
            entryType: 'LAND/DISARM',
            timeStamp: landTime,
            longitude: round6(this.config.startLon + smallRandom()),
            latitude: round6(this.config.startLat + smallRandom()),
            altitude: round4(this.config.startAlt),
        };
        entries.push({ ...landEntry, crc: (0, crc_1.computeCRC16)(landEntry) });
        return {
            permissionArtefact: this.config.permissionArtefactId,
            previousLogHash: this.config.previousLogHash,
            logEntries: entries,
        };
    }
    /**
     * Generates a chain of flightCount logs.
     * Each log's previousLogHash is set to the sha256 hex of the previous
     * log's serialized body. Callers must supply a serialize function to
     * avoid a circular dependency (hash-signer depends on types, not generator).
     *
     * @param flightCount   Number of consecutive flights to simulate
     * @param serializeFn   Function from hash-signer: (FlightLog) => string
     * @param hashFn        Function from hash-signer: (string) => string
     */
    generateChain(flightCount, serializeFn, hashFn) {
        const chain = [];
        let prevHash = '';
        for (let i = 0; i < flightCount; i++) {
            const gen = new FlightLogGenerator({
                ...this.config,
                previousLogHash: prevHash,
            });
            const log = gen.generateLog();
            chain.push(log);
            prevHash = hashFn(serializeFn(log));
        }
        return chain;
    }
}
exports.FlightLogGenerator = FlightLogGenerator;
// ── helpers ────────────────────────────────────────────────────────────────────
/** Returns a small random delta in [-0.003, +0.003] degrees */
function smallRandom() {
    return round6((Math.random() - 0.5) * 0.006);
}
function round6(n) {
    return Math.round(n * 1_000_000) / 1_000_000;
}
function round4(n) {
    return Math.round(n * 10_000) / 10_000;
}
//# sourceMappingURL=generator.js.map
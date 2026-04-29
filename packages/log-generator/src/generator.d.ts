import type { FlightLog, GeneratorConfig } from '@ds-blockchain/types';
/**
 * Generates NPNT-compliant Digital Sky flight logs with realistic GPS waypoints.
 * Supports both single-flight and chained multi-flight generation.
 */
export declare class FlightLogGenerator {
    private readonly config;
    constructor(config: GeneratorConfig);
    /**
     * Generates a single complete flight log.
     * Includes TAKEOFF/ARM, waypointCount HEARTBEAT entries, and LAND/DISARM.
     */
    generateLog(): FlightLog;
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
    generateChain(flightCount: number, serializeFn: (log: FlightLog) => string, hashFn: (serialized: string) => string): FlightLog[];
}
//# sourceMappingURL=generator.d.ts.map
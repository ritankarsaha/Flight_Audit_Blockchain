"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeCRC16 = computeCRC16;
/**
 * Computes CRC-16/CCITT-FALSE over the concatenated entry fields.
 * Concatenation order: entryType + timeStamp + longitude + latitude + altitude
 * Numbers are concatenated as their string representation (e.g. 77.59 → "77.59").
 */
function computeCRC16(entry) {
    const raw = String(entry.entryType) +
        String(entry.timeStamp) +
        String(entry.longitude) +
        String(entry.latitude) +
        String(entry.altitude);
    const bytes = Buffer.from(raw, 'utf8');
    let crc = 0xffff;
    for (const byte of bytes) {
        crc ^= byte << 8;
        for (let i = 0; i < 8; i++) {
            crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
            crc &= 0xffff;
        }
    }
    return crc;
}
//# sourceMappingURL=crc.js.map
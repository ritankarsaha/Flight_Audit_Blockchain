import { z } from 'zod';

export const LogEntrySchema = z.object({
  entryType: z.enum(['TAKEOFF/ARM', 'LAND/DISARM', 'TIME_BREACH', 'VOLUME_BREACH', 'HEARTBEAT']),
  timeStamp: z.number().int().positive(),
  longitude: z.number().min(-180).max(180),
  latitude:  z.number().min(-90).max(90),
  altitude:  z.number(),
  crc:       z.number().int().nonnegative(),
});

export const FlightLogSchema = z.object({
  permissionArtefact: z.string().min(1),
  previousLogHash:    z.string(),
  logEntries:         z.array(LogEntrySchema).min(1),
});

export const SignedFlightLogSchema = z.object({
  flightLog: FlightLogSchema,
  signature: z.string().min(1),
});

export const SubmitRequestSchema = z.object({
  signedFlightLog:  SignedFlightLogSchema,
  droneId:          z.string().min(1, 'droneId is required'),
  pilotId:          z.string().min(1, 'pilotId is required'),
  dronePublicKeyPem: z.string().min(1, 'dronePublicKeyPem is required'),
});

export type SubmitRequest = z.infer<typeof SubmitRequestSchema>;

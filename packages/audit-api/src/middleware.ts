import type { Request, Response, NextFunction } from 'express';

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    console.log(`${req.method} ${req.path} → ${res.statusCode} (${ms}ms)`);
  });
  next();
}

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
) {
  console.error('Unhandled error:', err.message);
  res.status(500).json({
    error:     'Internal server error',
    code:      'INTERNAL_ERROR',
    timestamp: new Date().toISOString(),
  });
}

export function notFound(req: Request, res: Response) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.path}`,
    code:  'NOT_FOUND',
  });
}

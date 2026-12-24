/**
 * Minimal structured request logger.
 * Deliberately excludes headers, cookies, bodies, and query secrets.
 */
export function requestLogger(config) {
  return function logRequest(req, res, next) {
    if (config.logLevel === 'silent') return next();
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      const entry = {
        time: new Date().toISOString(),
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Number(durationMs.toFixed(1)),
      };
      console.log(JSON.stringify(entry));
    });
    next();
  };
}

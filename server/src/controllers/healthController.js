export function createHealthController({ checkDb }) {
  return async function getHealth(_req, res) {
    let dbStatus = 'not_configured';
    let healthy = true;

    if (typeof checkDb === 'function') {
      try {
        await checkDb();
        dbStatus = 'connected';
      } catch {
        dbStatus = 'unavailable';
        healthy = false;
      }
    }

    const statusCode = healthy ? 200 : 503;
    return res.status(statusCode).json({
      data: {
        status: healthy ? 'ok' : 'degraded',
        service: 'queueless-server',
        database: dbStatus,
        timestamp: new Date().toISOString(),
      },
    });
  };
}

const API_CSP = "default-src 'none'; frame-ancestors 'none'";
const SPA_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export function securityHeaders(config) {
  return function setSecurityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    // Strict JSON CSP for API endpoints; self-hosted SPA CSP for built frontend assets/HTML
    const isApiRoute = req.path === '/api' || req.path.startsWith('/api/');
    res.setHeader('Content-Security-Policy', isApiRoute ? API_CSP : SPA_CSP);
    // Preserve camera access for html5-qrcode on same origin
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    if (config.isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  };
}

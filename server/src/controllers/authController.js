import { buildSessionCookie, buildClearSessionCookie, parseCookies } from '../utils/cookies.js';

export function createAuthController({ config, authService }) {
  return {
    async login(req, res, next) {
      try {
        const result = await authService.login({
          email: req.body?.email,
          password: req.body?.password,
          userAgent: req.headers['user-agent'] || null,
        });
        res.setHeader('Set-Cookie', buildSessionCookie(config, result.rawToken, result.maxAgeSeconds));
        return res.status(200).json({
          data: {
            user: result.user,
            expires_at: result.expiresAt,
          },
        });
      } catch (err) {
        return next(err);
      }
    },

    logout(req, res) {
      const cookies = parseCookies(req.headers.cookie);
      const rawToken = cookies[config.sessionCookieName] || req.sessionToken;
      if (rawToken) {
        authService.logout(rawToken);
      }
      res.setHeader('Set-Cookie', buildClearSessionCookie(config));
      return res.status(200).json({
        data: { logged_out: true },
      });
    },

    me(req, res) {
      const { id: _internalId, ...safeUser } = req.user;
      return res.status(200).json({
        data: { user: safeUser },
      });
    },
  };
}

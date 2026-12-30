import jwtAuth from './jwtAuth.js';

// requireRole('student'), requireRole('company'), requireRole('supervisor', 'coordinator'), ...
// Always authenticates first (jwtAuth), then enforces role membership (403).
export default function requireRole(...roles) {
  return [
    jwtAuth,
    (req, res, next) => {
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({ error: 'Access denied. Insufficient permissions.' });
      }
      return next();
    },
  ];
}

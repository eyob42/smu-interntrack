import jwt from 'jsonwebtoken';

// Verifies the smu_token HttpOnly cookie and attaches req.user = { id, role }.
// Missing or invalid token -> 401.
export default function jwtAuth(req, res, next) {
  const token = req.cookies?.smu_token;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.sub, role: payload.role };
    return next();
  } catch {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
}

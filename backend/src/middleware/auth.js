import jwt from 'jsonwebtoken';

export function requireAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.staff = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

export function requireClinic(req, res, next) {
  if (req.staff.clinicId !== req.params.clinicId) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
}

import jwt from 'jsonwebtoken';

// The audience keeps the two kinds of token apart: a demo visitor's chat token is never
// accepted by the staff API, and a staff token is never accepted by the demo chat.
const STAFF = 'staff';
const DEMO_VISITOR = 'demo-visitor';

const sign = (claims, audience, expiresIn) => jwt.sign(claims, process.env.JWT_SECRET, { audience, expiresIn });

function verify(token, audience) {
  try {
    return jwt.verify(token, process.env.JWT_SECRET, { audience, algorithms: ['HS256'] });
  } catch {
    return null;
  }
}

export const signStaffToken = ({ staffId, clinicId, role, doctorId }, expiresIn = '12h') =>
  sign({ staffId, clinicId, role, doctorId }, STAFF, expiresIn);
export const verifyStaffToken = (token) => verify(token, STAFF);

export const signDemoToken = ({ clinicId, phone }, expiresIn = '24h') => sign({ clinicId, phone }, DEMO_VISITOR, expiresIn);
export const verifyDemoToken = (token) => verify(token, DEMO_VISITOR);

export const bearerToken = (req) => /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];

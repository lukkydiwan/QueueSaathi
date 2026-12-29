import { ready } from '../config/ready.js';
import { verifyDemoToken, verifyStaffToken } from '../utils/tokens.js';
import logger from '../utils/logger.js';
import { chatRoom, doctorRoom, receptionRoom } from './rooms.js';

const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** Decides what a connection may listen to from its signed token alone. */
export function accessFor(token) {
  const staff = verifyStaffToken(token);
  if (staff?.role === 'doctor') {
    return staff.doctorId ? { rooms: [doctorRoom(staff.clinicId, staff.doctorId)], exp: staff.exp } : null;
  }
  if (staff) return { rooms: [receptionRoom(staff.clinicId)], exp: staff.exp };

  // A demo visitor plays both sides of their own clinic, so one connection serves both.
  const visitor = verifyDemoToken(token);
  if (visitor) {
    return {
      rooms: [receptionRoom(visitor.clinicId), chatRoom(visitor.clinicId, visitor.phone)],
      exp: visitor.exp,
    };
  }
  return null;
}

export function setupSocket(io) {
  io.use(async (socket, next) => {
    const access = accessFor(socket.handshake.auth?.token);
    if (!access) return next(new Error('unauthorized'));
    try {
      await ready();
    } catch (err) {
      logger.error('Socket refused: databases are not ready', { error: err.message });
      return next(new Error('unavailable'));
    }
    socket.data.access = access;
    return next();
  });

  // Clients send nothing. They are placed in rooms here and only ever receive.
  io.on('connection', (socket) => {
    const { rooms, exp } = socket.data.access;
    socket.join(rooms);
    const expiry = setTimeout(() => socket.disconnect(true), Math.min(exp * 1000 - Date.now(), MAX_TIMEOUT_MS));
    socket.on('disconnect', () => clearTimeout(expiry));
  });
}

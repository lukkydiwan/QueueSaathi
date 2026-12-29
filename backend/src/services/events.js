import redis from '../config/redis.js';
import { chatRoom, doctorRoom, receptionRoom } from '../socket/rooms.js';

let io = null;
export const setSocketServer = (server) => { io = server; };

// Events carry no patient data. They tell a browser to refetch, and the API then checks access.
// `flush` resolves once Redis has the event: a function can be frozen as soon as it responds,
// so callers wait for this before responding.
async function publish(rooms, event, data) {
  io.to(rooms).emit(event, data);
  await redis.flush();
}

export const queueChanged = (clinicId, doctorId) =>
  publish([receptionRoom(clinicId), doctorRoom(clinicId, doctorId)], 'queue:changed', { doctorId: String(doctorId) });

export const chatChanged = (clinicId, phone) => publish(chatRoom(clinicId, phone), 'chat:changed', {});

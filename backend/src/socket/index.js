import logger from '../utils/logger.js';

export function setupSocket(io) {
  io.on('connection', (socket) => {
    logger.debug('Socket connected', { id: socket.id });

    // Doctor dashboard joins their room
    socket.on('join:doctor', ({ clinicId, doctorId }) => {
      const room = `clinic:${clinicId}:doctor:${doctorId}`;
      socket.join(room);
      logger.debug('Joined room', { room });
    });

    // Admin/receptionist joins all doctor rooms for the clinic
    socket.on('join:clinic', ({ clinicId }) => {
      socket.join(`clinic:${clinicId}:admin`);
      logger.debug('Admin joined clinic', { clinicId });
    });

    socket.on('disconnect', () => {
      logger.debug('Socket disconnected', { id: socket.id });
    });
  });
}

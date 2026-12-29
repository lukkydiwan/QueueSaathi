export const receptionRoom = (clinicId) => `clinic:${clinicId}:reception`;
export const doctorRoom = (clinicId, doctorId) => `clinic:${clinicId}:doctor:${doctorId}`;
export const chatRoom = (clinicId, phone) => `clinic:${clinicId}:chat:${phone}`;

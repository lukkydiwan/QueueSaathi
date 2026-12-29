// Clinics run on Indian time, whatever time zone this browser is in.
const TIME_ZONE = 'Asia/Kolkata';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const clockFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const displayFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit', hour12: true,
});

/** HH:mm in India, for a time input. */
export const clockInIndia = (date = new Date()) => clockFormat.format(date);

/** The moment when India's clocks show HH:mm today. India has no daylight saving. */
export const indiaTimeToday = (clock, now = new Date()) => new Date(`${dateFormat.format(now)}T${clock}:00+05:30`);

export const formatTimeInIndia = (date) => displayFormat.format(new Date(date));

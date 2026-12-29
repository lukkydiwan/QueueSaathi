// Every clinic is in India. Functions run in UTC, so never use server-local dates for clinic logic.
export const CLINIC_TIME_ZONE = 'Asia/Kolkata';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: CLINIC_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const clockFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLINIC_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const displayFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: CLINIC_TIME_ZONE, hour: 'numeric', minute: '2-digit', hour12: true,
});

/** Today's date in India as YYYY-MM-DD. */
export const todayInIndia = (now = new Date()) => dateFormat.format(now);

/** Current clock time in India as HH:mm, comparable as a string. */
export const clockInIndia = (now = new Date()) => clockFormat.format(now);

/** A time to show a person, for example "2:30 pm". */
export const formatTimeInIndia = (date) => displayFormat.format(new Date(date));

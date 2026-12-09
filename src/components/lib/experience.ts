/**
 * Experience, worked out from the dates at build time so it never goes stale.
 * Total counts from the internship start; the breakdown shows full-time and internship separately.
 * Rounded down, never up. The site rebuilds on every push, so the numbers move with the calendar.
 */
const INTERNSHIP_START = new Date(Date.UTC(2024, 1, 1)); // Feb 2024
const FULLTIME_START = new Date(Date.UTC(2024, 8, 1)); // Sep 2024 (official joining)
const INTERNSHIP_MONTHS = 7; // Feb to Aug 2024

const yearsSince = (d: Date) =>
  Math.floor(((Date.now() - d.getTime()) / (365.25 * 24 * 3600 * 1000)) * 10) / 10;

export const EXPERIENCE_YEARS = yearsSince(INTERNSHIP_START);
export const EXPERIENCE_LABEL = EXPERIENCE_YEARS.toFixed(1);
export const FULLTIME_LABEL = yearsSince(FULLTIME_START).toFixed(1);
export const EXPERIENCE_BREAKDOWN = `${FULLTIME_LABEL} yrs full-time + ${INTERNSHIP_MONTHS} mo internship`;

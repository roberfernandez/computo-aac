// Annual additions to the unchanged 28-day KLMN rotation. Never extrapolate
// these dates to another year or to the inverse 75% rotation.
export type CalendarLetter = "K" | "L" | "M" | "N";
export const LETTER_CALENDARS: Record<number, {
  revision: string;
  source: { filename: string; sha256: string; pages: Record<CalendarLetter, number> };
  rests: Record<CalendarLetter, readonly string[]>;
}> = {
  2027: {
    revision: "2027-klmn-1",
    source: {
      filename: "Calendari_lletres_2027.pdf",
      sha256: "291e0a51729f96570c205c4154baf2f1d8fb3e54c4d6d18ab5914b7ef7465d53",
      pages: { K: 1, L: 2, M: 3, N: 4 },
    },
    rests: {
      K: [],
      L: ["01-06", "05-17", "06-24", "09-24", "11-01", "12-08"],
      M: ["03-29", "10-12", "12-06"],
      N: ["01-01", "03-26"],
    },
  },
};

export function officialLetterRest(year: number, month: number, day: number, letter: CalendarLetter): "FEST" | undefined {
  const date = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return LETTER_CALENDARS[year]?.rests[letter]?.includes(date) ? "FEST" : undefined;
}

export function hasOfficialLetterCalendar(year: number): boolean {
  return !!LETTER_CALENDARS[year];
}

export function letterCalendarRevision(year: number): string | undefined {
  return LETTER_CALENDARS[year]?.revision;
}

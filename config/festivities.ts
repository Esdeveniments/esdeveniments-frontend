import type {
  FestivitySlug,
  FestivityType,
  FestivityWindow,
} from "types/festivity";
import { addDaysYmd, easterSundayYmd } from "@utils/date-helpers";

/**
 * The Nadal season: an event belongs to the season it starts in, from
 * 1 November to 10 January (so the Reis and late pessebres count).
 */
const nadalWindow = (seasonYear: number): FestivityWindow => ({
  from: `${seasonYear}-11-01`,
  to: `${seasonYear + 1}-01-10`,
});

/**
 * Carnaval moves with Easter: Ash Wednesday is Easter − 46 days. In 2026, 99%
 * of the acts fell from two weeks before Ash Wednesday to 13 days after it;
 * the earlier ones were sign-ups, workshops and poster launches.
 */
const carnavalWindow = (seasonYear: number): FestivityWindow => {
  const ashWednesday = addDaysYmd(easterSundayYmd(seasonYear), -46);
  return {
    from: addDaysYmd(ashWednesday, -14),
    to: addDaysYmd(ashWednesday, 13),
  };
};

/** Setmana Santa rides with Easter: two weeks before it to the day after. */
const setmanaSantaWindow = (seasonYear: number): FestivityWindow => {
  const easter = easterSundayYmd(seasonYear);
  return {
    from: addDaysYmd(easter, -14),
    to: addDaysYmd(easter, 2),
  };
};

const fixedWindow = (
  start: string,
  end: string,
): ((seasonYear: number) => FestivityWindow) => {
  return (seasonYear) => ({
    from: `${seasonYear}-${start}`,
    to: `${seasonYear}-${end}`,
  });
};

/**
 * Sitemap and link order. Membership lives in the backend's event_festivity
 * table (FestivityTaggingService); the frontend only knows each type's window.
 */
export const FESTIVITY_TYPES: readonly FestivityType[] = [
  {
    slug: "nadal",
    messageKey: "nadal",
    yearOffset: 0,
    window: nadalWindow,
    leadDays: 0,
  },
  {
    slug: "fires-de-nadal",
    messageKey: "firesDeNadal",
    yearOffset: 0,
    window: nadalWindow,
    leadDays: 0,
  },
  {
    slug: "pessebres-vivents",
    messageKey: "pessebresVivents",
    yearOffset: 0,
    window: nadalWindow,
    leadDays: 0,
  },
  {
    slug: "cavalcades-de-reis",
    messageKey: "cavalcadesDeReis",
    yearOffset: 1,
    window: nadalWindow,
    leadDays: 0,
  },
  {
    slug: "carnaval",
    messageKey: "carnaval",
    yearOffset: 0,
    window: carnavalWindow,
    // Links show from about mid-January, as towns announce their rues.
    leadDays: 21,
  },
  {
    slug: "setmana-santa",
    messageKey: "setmanaSanta",
    yearOffset: 0,
    window: setmanaSantaWindow,
    leadDays: 21,
  },
  {
    slug: "sant-jordi",
    messageKey: "santJordi",
    yearOffset: 0,
    window: fixedWindow("04-15", "04-28"),
    leadDays: 14,
  },
  {
    slug: "sant-joan",
    messageKey: "santJoan",
    yearOffset: 0,
    window: fixedWindow("06-18", "06-26"),
    leadDays: 21,
  },
  {
    slug: "castanyada",
    messageKey: "castanyada",
    yearOffset: 0,
    window: fixedWindow("10-18", "11-04"),
    leadDays: 21,
  },
  {
    slug: "fires-medievals",
    messageKey: "firesMedievals",
    yearOffset: 0,
    window: fixedWindow("01-01", "12-31"),
    leadDays: 0,
    rollingYear: true,
    // Always in season, so it stays out of the nav bar during peak Christmas
    // (15 Nov – 10 Jan) while remaining linked from /festes-majors.
    showInNavBar: (date) => date.slice(5) > "01-10" && date.slice(5) < "11-15",
  },
];

export const FESTIVITY_SLUGS: readonly FestivitySlug[] = FESTIVITY_TYPES.map(
  (type) => type.slug,
);

import type { EventSummaryResponseDTO } from "./api/event";
import type { FestaMajorPlacedAct } from "./festa-major";

/** Catalonia-wide festivity collections; each is also its URL segment (/fires-de-nadal). */
export type FestivitySlug =
  | "nadal"
  | "fires-de-nadal"
  | "pessebres-vivents"
  | "cavalcades-de-reis"
  | "carnaval"
  | "setmana-santa"
  | "sant-jordi"
  | "sant-joan"
  | "castanyada"
  | "fires-medievals";

/** Message key under Pages.Festivity.types (next-intl keys are camelCase). */
export type FestivityMessageKey =
  | "nadal"
  | "firesDeNadal"
  | "pessebresVivents"
  | "cavalcadesDeReis"
  | "carnaval"
  | "setmanaSanta"
  | "santJordi"
  | "santJoan"
  | "castanyada"
  | "firesMedievals";

/** A season's dates, both "YYYY-MM-DD" and inclusive. */
export interface FestivityWindow {
  from: string;
  to: string;
}

export interface FestivityType {
  slug: FestivitySlug;
  messageKey: FestivityMessageKey;
  /** Added to the season's start year in titles: the Reis ride in January. */
  yearOffset: 0 | 1;
  /**
   * The dates an event must start in to count for the season that starts in
   * `seasonYear`. A season may cross the year (Nadal) or move (Carnaval).
   */
  window: (seasonYear: number) => FestivityWindow;
  /** Days before `window.from` that site links to the page start showing. */
  leadDays: number;
  /** The season covers the whole calendar year (fires medievals). */
  rollingYear?: boolean;
  /**
   * Extra gate for `inSeasonFestivities` (homepage and listing bars): a
   * year-round type that would clutter peak seasons can opt out there while
   * staying linked from /festes-majors and the cross-links.
   */
  showInNavBar?: (date: string) => boolean;
}

/** A compact row (past acts, last season's towns) with a thumbnail; links to the event. */
export type FestivityListItem = FestaMajorPlacedAct;

/** What the cached reader keeps per festivity and season. */
export interface FestivitySeasons {
  current: EventSummaryResponseDTO[];
  previous: FestivityListItem[];
}

export interface FestivityPageData {
  slug: FestivitySlug;
  /** The year the season starts (Nadal 2026 runs into January 2027). */
  seasonYear: number;
  /** The year in titles: seasonYear plus the type's yearOffset. */
  year: number;
  today: string;
  /** False when the backend failed: the page says so and keeps default robots. */
  available: boolean;
  upcoming: EventSummaryResponseDTO[];
  /** This season's events that are already over. */
  past: FestivityListItem[];
  /** Last season's events in towns with no date this season yet. */
  pending: FestivityListItem[];
  /** Towns with an event this season. */
  towns: number;
  indexable: boolean;
}

export interface DirectoryRegionOption {
  slug: string;
  name: string;
  count: number;
  /** Region hub URL, filled server-side only for `listRegions`-eligible regions. */
  href?: string;
  /** "Veure pàgina de <Comarca>", precomputed server-side for `href` regions. */
  linkLabel?: string;
}

export interface DirectoryMonthOption {
  /** Two-digit month ("01"–"12"), matches `data-directory-month`. */
  month: string;
  /** Anchor id without `#` (e.g. "mes-08"), precomputed via `monthAnchorId`. */
  anchorId: string;
  /** Short localized label ("Gen.", "Feb.", …) for compact rail pills. */
  label: string;
  /** Initial SSR town count for this month. */
  count: number;
  /** Highlights the current calendar month (from server's `today`). */
  isCurrent?: boolean;
}

export type DirectoryWhenFilter = "all" | "weekend";

export interface DirectoryFilterCounts {
  upcoming: number;
  pending: number;
  past: number;
}

export interface RegionTaggedItem {
  regionSlug?: string | null;
  regionName?: string | null;
}

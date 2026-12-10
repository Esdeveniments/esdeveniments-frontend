/** One earlier event the visitor viewed or saved, as kept in this browser. */
export interface ForYouHistoryEntry {
  id: string;
  /** The event's first category slug; "" when it had none. */
  category: string;
  town: string;
  viewedAt?: number;
  savedAt?: number;
}

/** An event about to be recorded: the page's event, or a favorite toggle. */
export interface ForYouActivity {
  id: string;
  category?: string;
  town?: string;
}

/** The event fields the ranker reads: a candidate, or a card of the current row. */
export interface ForYouEvent {
  id: string;
  title: string;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  city?: {
    slug: string;
    latitude?: number | null;
    longitude?: number | null;
  } | null;
  categories: { slug: string }[];
}

export type ForYouMatchLevel = "primary" | "secondary";
export type ForYouSignal = "save" | "view";

/** One earlier event's contribution to a card's score. */
export interface ForYouDriver {
  entryId: string;
  category: string;
  signal: ForYouSignal;
  level: ForYouMatchLevel;
  points: number;
}

export interface ForYouCard<T extends ForYouEvent> {
  event: T;
  points: number;
  drivers: ForYouDriver[];
  /** Town-centre distance from the source town; null without coordinates. */
  km: number | null;
  inTown: boolean;
  /** True for a card that comes from the current related row. */
  existing: boolean;
}

export type ForYouReason =
  | "replaced"
  | "no-history"
  | "fewer-than-two"
  | "current-row-stronger";

export interface ForYouProposal<T extends ForYouEvent> {
  replace: boolean;
  reason: ForYouReason;
  /** The row to show when `replace` is true: the first four, then the rest of the current order. */
  cards: ForYouCard<T>[];
  /** Matching picks in the town pool; fewer than four asks for the nearby list. */
  localMatches: number;
  /** The category and signal behind the most points across the first four cards. */
  reasonCategory: string;
  reasonSignal: ForYouSignal;
}

export interface ForYouRankInput<T extends ForYouEvent> {
  sourceEventId: string;
  town: { slug: string; latitude: number; longitude: number };
  history: ForYouHistoryEntry[];
  townCandidates: T[];
  nearbyCandidates: T[];
  relatedEvents: T[];
  /** Every promoted event on the page, so a candidate never repeats one. */
  promotedIds: string[];
  now?: Date;
}

import type { EventSummaryResponseDTO } from "types/api/event";
import type { CardEvent } from "types/props";

/** What the candidate route returns per event: the card's event shape. */
export type ForYouCandidateDTO = CardEvent;

/** A card of the Per a tu row: a candidate from the route, or a card of the current related row. */
export type ForYouRowEvent = ForYouCandidateDTO | EventSummaryResponseDTO;

export type ForYouScope = "town" | "nearby";

export interface ForYouCandidatesResponseDTO {
  place: string;
  scope: ForYouScope;
  from: string;
  to: string;
  /** The town centre the server used, and the origin of every distance. */
  origin: { latitude: number; longitude: number };
  events: ForYouCandidateDTO[];
}

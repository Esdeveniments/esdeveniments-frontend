import type { CardEvent } from "types/props";

/** What the candidate route returns per event: the card's event shape. */
export type ForYouCandidateDTO = CardEvent;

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

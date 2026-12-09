import type { CitySummaryResponseDTO } from "./city";
import type { EventSummaryResponseDTO, RegionSummaryResponseDTO } from "./event";

export type FestaCoverageMode =
  | "PROGRAMME"
  | "SINGLE_EVENT"
  | "INCOMPLETE_AGENDA";

export type FestaEditionStatus = "ANNOUNCED" | "PUBLISHED" | "PENDING_REVIEW";

/** One edition row of GET /api/festes. */
export interface FestaEditionSummaryDTO {
  editionId: number;
  festaId: number;
  festaSlug: string;
  /** "" for the town's own festa major; a hashtag key ("hivern") for named ones. */
  legacyKey: string | null;
  festaName: string;
  kind: string;
  season: number;
  startDate: string;
  endDate: string;
  status: FestaEditionStatus;
  coverageMode: FestaCoverageMode;
  officialUrl: string | null;
  actCount: number;
  imageUrl: string | null;
  firstActSlug: string | null;
  firstActEndDate: string | null;
  city: CitySummaryResponseDTO;
  region: RegionSummaryResponseDTO | null;
  updatedAt?: string;
}

/** Edition metadata inside a festa detail (no acts). */
export interface FestaEditionMetaDTO {
  id: number;
  season: number;
  startDate: string;
  endDate: string;
  status: FestaEditionStatus;
  coverageMode: FestaCoverageMode;
  officialUrl: string | null;
  datesLocked: boolean;
  actCount: number;
  updatedAt?: string;
}

/** GET /api/festes/{slug} - the festa, its editions and the chosen one's acts. */
export interface FestaDetailResponseDTO {
  id: number;
  slug: string;
  legacyKey: string | null;
  name: string;
  kind: string;
  city: CitySummaryResponseDTO;
  region: RegionSummaryResponseDTO | null;
  /** The selected edition (requested, or the closest upcoming/ongoing one). */
  edition: FestaEditionMetaDTO | null;
  /** Every public edition, newest season first. */
  editions: FestaEditionMetaDTO[];
  /** Approved, non-cancelled acts of the selected edition, in programme order. */
  acts: EventSummaryResponseDTO[];
}

/** GET /api/festivities?slug=&season= - this and last season's events. */
export interface FestivityCollectionResponseDTO {
  slug: string;
  seasonYear: number;
  current: EventSummaryResponseDTO[];
  previous: EventSummaryResponseDTO[];
}

export interface FetchFestesParams {
  place?: string;
  from?: string;
  to?: string;
  season?: number;
  kind?: string;
}

/** fetch options for the festes-external readers (timeout + abort). */
export interface FestaExternalOptions {
  timeout?: number;
  signal?: AbortSignal;
}

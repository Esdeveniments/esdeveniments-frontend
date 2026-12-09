import { z } from "zod";
import {
  CitySummaryResponseDTOSchema,
  EventSummaryResponseDTOSchema,
  RegionSummaryResponseDTOSchema,
  enhanceEventImage,
} from "./event";
import type {
  FestaDetailResponseDTO,
  FestaEditionSummaryDTO,
  FestivityCollectionResponseDTO,
} from "types/api/festa";

const FestaEditionStatusSchema = z.enum([
  "ANNOUNCED",
  "PUBLISHED",
  "PENDING_REVIEW",
]);

const FestaCoverageModeSchema = z
  .enum(["PROGRAMME", "SINGLE_EVENT", "INCOMPLETE_AGENDA"])
  .catch("PROGRAMME");

const textOrNull = z
  .string()
  .nullable()
  .transform((v) => (v && v.trim() ? v.trim() : null));

const safeUrlOrNull = z
  .string()
  .nullable()
  .transform((v) => (v && /^https?:\/\//i.test(v.trim()) ? v.trim() : null));

const FestaEditionMetaSchema = z.object({
  id: z.number().int(),
  season: z.number().int(),
  startDate: z.string(),
  endDate: z.string(),
  status: FestaEditionStatusSchema,
  coverageMode: FestaCoverageModeSchema,
  officialUrl: safeUrlOrNull.optional().transform((v) => v ?? null),
  datesLocked: z.boolean().nullish().transform((v) => v ?? false),
  actCount: z.number().int().nullish().transform((v) => v ?? 0),
  updatedAt: z
    .string()
    .nullish()
    .transform((v) => v ?? undefined),
});

const FestaEditionSummarySchema = z
  .object({
    editionId: z.number().int(),
    festaId: z.number().int(),
    festaSlug: z.string().min(1),
    legacyKey: z.string().nullish().transform((v) => v ?? null),
    festaName: z.string(),
    kind: z.string(),
    season: z.number().int(),
    startDate: z.string(),
    endDate: z.string(),
    status: FestaEditionStatusSchema,
    coverageMode: FestaCoverageModeSchema,
    officialUrl: safeUrlOrNull.optional().transform((v) => v ?? null),
    actCount: z.number().int().nullish().transform((v) => v ?? 0),
    imageUrl: textOrNull.optional().transform((v) => v ?? null),
    firstActSlug: textOrNull.optional().transform((v) => v ?? null),
    firstActEndDate: textOrNull.optional().transform((v) => v ?? null),
    city: CitySummaryResponseDTOSchema,
    region: RegionSummaryResponseDTOSchema
      .nullish()
      .transform((v) => v ?? null),
    updatedAt: z
      .string()
      .nullish()
      .transform((v) => v ?? undefined),
  })
  .passthrough();

const FestaDetailSchema = z.object({
  id: z.number().int(),
  slug: z.string().min(1),
  legacyKey: z.string().nullish().transform((v) => v ?? null),
  name: z.string(),
  kind: z.string(),
  city: CitySummaryResponseDTOSchema,
  region: RegionSummaryResponseDTOSchema.nullish().transform((v) => v ?? null),
  edition: FestaEditionMetaSchema.nullish().transform((v) => v ?? null),
  editions: z.array(FestaEditionMetaSchema).default([]),
  acts: z.array(EventSummaryResponseDTOSchema).default([]),
});

const FestivityCollectionSchema = z.object({
  slug: z.string().min(1),
  seasonYear: z.number().int(),
  current: z.array(EventSummaryResponseDTOSchema).default([]),
  previous: z.array(EventSummaryResponseDTOSchema).default([]),
});

/** GET /api/festes rows. null on an invalid payload (callers throw). */
export function parseFestaEditionSummaries(
  input: unknown,
): FestaEditionSummaryDTO[] | null {
  const result = z.array(FestaEditionSummarySchema).safeParse(input);
  if (!result.success) {
    console.error("parseFestaEditionSummaries: invalid payload", result.error);
    return null;
  }
  const summaries: FestaEditionSummaryDTO[] = result.data;
  return summaries.map(enhanceEventImage);
}

/** GET /api/festes/{slug}. null on an invalid payload (callers throw). */
export function parseFestaDetail(
  input: unknown,
): FestaDetailResponseDTO | null {
  const result = FestaDetailSchema.safeParse(input);
  if (!result.success) {
    console.error("parseFestaDetail: invalid payload", result.error);
    return null;
  }
  const detail: FestaDetailResponseDTO = result.data;
  return { ...detail, acts: detail.acts.map(enhanceEventImage) };
}

/** GET /api/festivities. null on an invalid payload (callers throw). */
export function parseFestivityCollection(
  input: unknown,
): FestivityCollectionResponseDTO | null {
  const result = FestivityCollectionSchema.safeParse(input);
  if (!result.success) {
    console.error("parseFestivityCollection: invalid payload", result.error);
    return null;
  }
  const collection: FestivityCollectionResponseDTO = result.data;
  return {
    ...collection,
    current: collection.current.map(enhanceEventImage),
    previous: collection.previous.map(enhanceEventImage),
  };
}

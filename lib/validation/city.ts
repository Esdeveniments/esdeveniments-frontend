import { z } from "zod";
import type { CitySummaryResponseDTO } from "types/api/city";
import type { PagedResponseDTO } from "types/api/event";
import { CitySummaryResponseDTOSchema, PagedResponseMetaSchema } from "./event";

export const CitySummaryArraySchema = z.array(CitySummaryResponseDTOSchema);

export function parseCitiesStrict(
  input: unknown,
): CitySummaryResponseDTO[] | null {
  const result = CitySummaryArraySchema.safeParse(input);
  if (!result.success) {
    console.error("parseCities: invalid cities payload", result.error.format());
    return null;
  }
  return result.data;
}

export function parseCities(input: unknown): CitySummaryResponseDTO[] {
  return parseCitiesStrict(input) ?? [];
}

export function parseCity(input: unknown): CitySummaryResponseDTO | null {
  const result = CitySummaryResponseDTOSchema.safeParse(input);
  if (!result.success) {
    console.error("parseCity: invalid city payload", result.error.format());
    return null;
  }
  return result.data;
}

const PagedCitiesSchema = PagedResponseMetaSchema.extend({
  content: z.array(CitySummaryResponseDTOSchema),
});

export function parsePagedCities(
  input: unknown
): PagedResponseDTO<CitySummaryResponseDTO> | null {
  const result = PagedCitiesSchema.safeParse(input);
  if (!result.success) {
    console.error("parsePagedCities: invalid paged cities payload", result.error);
    return null;
  }
  return result.data;
}

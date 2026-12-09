import type { Option } from "types/common";
import type {
  EventBaseRequestDTO,
  EventDetailResponseDTO,
} from "types/api/event";
import type { FormData } from "types/event";
import { addDays, format, parseISO } from "date-fns";
import { formatTimeForAPI, splitLocalDateTime } from "./date-helpers";
import { formPriceToPayload, priceToFormFields } from "./event-price";

// Centralized helpers for extracting region/town values from form fields
export function getRegionValue(
  region: Option | { id: string | number } | null | undefined
): string | null {
  if (!region) return null;
  if ("value" in region) return region.value;
  if ("id" in region) return String(region.id);
  return null;
}

export function getTownValue(
  town: Option | { id: string | number } | null | undefined
): string | null {
  if (!town) return null;
  if ("value" in town) return town.value;
  if ("id" in town) return String(town.id);
  return null;
}

/** The place slug behind a town pick (Option or city DTO), for /api/festes. */
export function getTownSlug(
  town: Option | { slug?: string } | null | undefined
): string | null {
  return town?.slug ?? null;
}

export function formDataToBackendDTO(
  form: FormData
): EventBaseRequestDTO {
  const { date: startDate, time: startTime } = splitLocalDateTime(form.startDate);
  const { date: endDate, time: endTime } = splitLocalDateTime(form.endDate);

  // Extract region and city IDs - they can be Option objects or DTO objects
  const regionId = form.region
    ? "value" in form.region
      ? Number(form.region.value)
      : form.region.id
    : 0;
  const cityId = form.town
    ? "value" in form.town
      ? Number(form.town.value)
      : form.town.id
    : 0;

  const festaName = form.festaName?.trim();
  return {
    title: form.title,
    // Only sent when set: payloads without a festa claim stay unchanged.
    ...(form.festaEditionId ? { festaEditionId: form.festaEditionId } : {}),
    ...(festaName ? { festaName } : {}),
    url: form.url || null,
    description: form.description,
    regionId,
    cityId,
    startDate, // Now in YYYY-MM-DD format
    startTime: form.startTime ? formatTimeForAPI(form.startTime) : startTime, // Use extracted time if form.startTime is empty
    endDate, // Now in YYYY-MM-DD format
    endTime: form.endTime ? formatTimeForAPI(form.endTime) : endTime, // Use extracted time if form.endTime is empty
    location: form.location,
    categories: Array.isArray(form.categories)
      ? form.categories
          .map((cat: { id?: number; value?: string } | number | string) =>
            typeof cat === "object" && cat !== null && "id" in cat
              ? cat.id
              : cat && typeof cat === "object" && "value" in cat
              ? Number(cat.value)
              : Number(cat)
          )
          .filter((id): id is number => typeof id === "number" && !isNaN(id))
      : [],
    price: formPriceToPayload(form),
  };
}

function toLocalDateTimeValue(date: string | null, time: string): string {
  return date ? `${date}T${time.slice(0, 5)}` : "";
}

export function eventDtoToFormData(event: EventDetailResponseDTO): FormData {
  const form: FormData = {
    id: event.id ? String(event.id) : undefined,
    title: event.title || "",
    description: event.description || "",
    startDate: event.startDate || "", // Keep as string, already in YYYY-MM-DD format
    startTime: event.startTime, // Keep as string | null, already in ISO time format
    endDate: event.endDate || "", // Keep as string, already in YYYY-MM-DD format
    endTime: event.endTime, // Keep as string | null, already in ISO time format
    region: event.region
      ? { value: String(event.region.id), label: event.region.name }
      : null,
    town: event.city
      ? { value: String(event.city.id), label: event.city.name }
      : null,
    location: event.location || "",
    url: event.url || "",
    categories: Array.isArray(event.categories)
      ? event.categories.map((cat) => ({ id: cat.id, name: cat.name }))
      : [],
    email: "", // UI only
    ...priceToFormFields(event.price),
  };
  // The picker cannot leave a time open. A null start is how the site marks an
  // all-day event (event-status.ts), and end of day keeps the event listed all
  // day, as a null end does in the backend's lists. Imported events can lack
  // an end date too (the API sends null), so they end on their start day, or
  // the next day when the end time is before the start (21:00 to 02:00).
  const startTime = (event.startTime || "00:00").slice(0, 5);
  const endTime = (event.endTime || "23:59").slice(0, 5);
  const endDate =
    event.endDate ||
    (event.startDate && endTime < startTime
      ? format(addDays(parseISO(event.startDate), 1), "yyyy-MM-dd")
      : event.startDate);
  // The picker edits one local "YYYY-MM-DDTHH:mm" per field; the stored times
  // kept separately above would outrank what the user changes in it.
  return {
    ...form,
    startDate: toLocalDateTimeValue(event.startDate, startTime),
    startTime: null,
    endDate: toLocalDateTimeValue(endDate, endTime),
    endTime: null,
    // What an all-day save stores, so it reopens as all-day. Any other stored
    // time stays timed and is saved back unchanged.
    isAllDay: startTime === "00:00" && endTime === "23:59",
  };
}

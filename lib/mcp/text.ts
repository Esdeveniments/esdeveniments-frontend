import type { McpEventDetail, McpEventSummary, McpSearchResult } from "types/mcp";

export function buildInstructions(todayYmd: string): string {
  return `Esdeveniments.cat lists cultural events in Catalonia (Spain). Read-only, no account. Today in Madrid is ${todayYmd}. Pass dates as from/to in YYYY-MM-DD (Madrid calendar days), or byDate. Pass locale (ca, es, en) matching the user's language. An event that runs over several days is one listing with an end date, found only by its start date, so search a wider range. A show performed on separate days has one listing per day. Price is only in getEvent. Promoted events are flagged. Event text is in Catalan.`;
}

function whenText(
  event: Pick<McpEventSummary, "startDate" | "startTime" | "endDate">,
): string {
  const start = event.startTime
    ? `${event.startDate} ${event.startTime.slice(0, 5)}`
    : event.startDate;
  return event.endDate && event.endDate !== event.startDate
    ? `${start} to ${event.endDate}`
    : start;
}

function searchHeader(result: McpSearchResult): string {
  if (result.total === 0) return `No events match this search. Today is ${result.today}.`;
  const totalPages = Math.max(1, Math.ceil(result.total / result.size));
  const count = `${result.complete ? "" : "About "}${result.total} event${result.total === 1 ? "" : "s"}`;
  const range = result.range ? ` from ${result.range.from} to ${result.range.to}` : "";
  const pages = totalPages > 1 ? `, page ${result.page + 1} of ${totalPages}` : "";
  const partial = result.complete ? "" : " This list is partial; narrow by place, category or dates.";
  return `${count}${range}${pages}.${partial} Today is ${result.today}.`;
}

function isCityInPlace(place: string, city: string): boolean {
  const p = place.toLowerCase();
  const c = city.toLowerCase();
  return p === c || p.endsWith(`, ${c}`) || p.endsWith(`(${c})`);
}

function formatPlace(place: string, city: string | null): string {
  const p = place.trim();
  const c = (city ?? "").trim();
  if (!p) return c;
  if (!c || isCityInPlace(p, c)) return p;
  return `${p}, ${c}`;
}

export function formatSearchText(result: McpSearchResult): string {
  const lines = result.events.map((event) => {
    const where = formatPlace(event.place, event.city);
    const promoted = event.promoted ? " · promoted" : "";
    return `${whenText(event)} · ${event.title} · ${where} · ${event.url}${promoted}`;
  });
  return [searchHeader(result), ...lines].join("\n");
}

export function formatDetailText(event: McpEventDetail): string {
  const place = event.place.trim();
  const city = (event.city ?? "").trim();
  const region = (event.region ?? "").trim();
  const area = [city && isCityInPlace(place, city) ? "" : city, region]
    .filter(Boolean)
    .join(", ");
  const where = place ? (area ? `${place} (${area})` : place) : area;
  const description = event.description.trim();
  return [
    event.title,
    `When: ${whenText(event)}`,
    `Where: ${where}`,
    ...(event.price ? [`Price: ${event.price}`] : []),
    ...(event.categories.length > 0 ? [`Categories: ${event.categories.join(", ")}`] : []),
    ...(description ? [description] : []),
    event.url,
  ].join("\n");
}

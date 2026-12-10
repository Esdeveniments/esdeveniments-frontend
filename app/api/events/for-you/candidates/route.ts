import { NextResponse } from "next/server";
import { FOR_YOU_CATEGORIES, isForYouPreviewEnabled } from "@config/for-you";
import { fetchCities } from "@lib/api/cities";
import { fetchForYouEventsPage } from "@lib/api/events";
import { fetchPlaces } from "@lib/api/places";
import { madridTodayYmd } from "@lib/dates";
import { buildEventsQuery } from "@utils/api-helpers";
import { addDaysYmd } from "@utils/date-helpers";
import { FOR_YOU_RADIUS_KM } from "@utils/for-you-ranking";
import type { CitySummaryResponseDTO } from "types/api/city";
import type { EventSummaryResponseDTO } from "types/api/event";
import type { ForYouCandidateDTO, ForYouScope } from "types/api/for-you";

const TOWN_PAGE_SIZE = 24;
const SAMPLE_SIZE = 12;
const WINDOW_DAYS = 20;
const NO_STORE = "no-store";
const PUBLIC_CACHE = "public, s-maxage=1800, stale-while-revalidate=3600";

function json(body: unknown, status: number, cacheControl: string) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": cacheControl },
  });
}

function toCandidate(event: EventSummaryResponseDTO): ForYouCandidateDTO {
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    imageUrl: event.imageUrl,
    startDate: event.startDate,
    startTime: event.startTime,
    endDate: event.endDate,
    endTime: event.endTime,
    location: event.location,
    isPromoted: event.isPromoted,
    hash: event.hash,
    updatedAt: event.updatedAt,
    city: event.city
      ? {
          slug: event.city.slug,
          name: event.city.name,
          latitude: event.city.latitude ?? null,
          longitude: event.city.longitude ?? null,
        }
      : null,
    region: event.region
      ? { slug: event.region.slug, name: event.region.name }
      : null,
    categories: event.categories.map((category) => ({
      slug: category.slug,
      name: category.name,
    })),
  };
}

function toCandidates(events: EventSummaryResponseDTO[]): ForYouCandidateDTO[] {
  const byId = new Map(events.map((event) => [event.id, event]));
  return [...byId.values()].map(toCandidate);
}

async function readPage(params: Parameters<typeof buildEventsQuery>[0]) {
  return fetchForYouEventsPage(buildEventsQuery(params).toString());
}

/** The town's first page, topped up with a sample per category when it is truncated. */
async function townCandidates(place: string, from: string, to: string) {
  const page = await readPage({ place, from, to, page: 0, size: TOWN_PAGE_SIZE });
  const events = [...page.content];
  if (page.totalElements > page.content.length) {
    const samples = await Promise.all(
      FOR_YOU_CATEGORIES.map((category) =>
        readPage({ place, from, to, page: 0, size: SAMPLE_SIZE, category }),
      ),
    );
    events.push(...samples.flatMap((sample) => sample.content));
  }
  return toCandidates(events);
}

/** Up to twelve events per category within the radius, minus the source town, inside the window. */
async function nearbyCandidates(
  city: CitySummaryResponseDTO,
  from: string,
  to: string,
) {
  if (
    !Number.isFinite(city.latitude) ||
    !Number.isFinite(city.longitude)
  ) {
    throw new Error("for-you candidates: town without coordinates");
  }
  const pages = await Promise.all(
    FOR_YOU_CATEGORIES.map((category) =>
      readPage({
        lat: city.latitude,
        lon: city.longitude,
        radius: FOR_YOU_RADIUS_KM,
        category,
        page: 0,
        size: SAMPLE_SIZE,
      }),
    ),
  );
  return toCandidates(
    pages
      .flatMap((page) => page.content)
      .filter(
        (event) =>
          event.city?.slug !== city.slug &&
          event.startDate >= from &&
          event.startDate <= to,
      ),
  );
}

/**
 * GET /api/events/for-you/candidates?place=<town>[&scope=nearby]
 *
 * The shared candidate pool for one town: every visitor gets the same events
 * and ranks them in the browser. Local preview only (see config/for-you.ts).
 */
export async function GET(request: Request) {
  if (!isForYouPreviewEnabled()) return new NextResponse(null, { status: 404 });

  const search = new URL(request.url).searchParams;
  const place = search.get("place");
  const rawScope = search.get("scope") ?? "town";
  if (!place || (rawScope !== "town" && rawScope !== "nearby")) {
    return json({ error: "Invalid request" }, 400, NO_STORE);
  }
  const scope: ForYouScope = rawScope;

  const [places, cities] = await Promise.all([fetchPlaces(), fetchCities()]);
  if (places.length === 0 || cities.length === 0) {
    return json({ error: "Places service unavailable" }, 503, NO_STORE);
  }
  const city = cities.find((candidate) => candidate.slug === place);
  const isTown = places.some(
    (candidate) => candidate.type === "CITY" && candidate.slug === place,
  );
  if (!isTown || !city) return json({ error: "Unknown town" }, 400, NO_STORE);

  const from = madridTodayYmd();
  const to = addDaysYmd(from, WINDOW_DAYS);
  try {
    const events =
      scope === "town"
        ? await townCandidates(place, from, to)
        : await nearbyCandidates(city, from, to);
    return json(
      {
        place,
        scope,
        from,
        to,
        origin: { latitude: city.latitude, longitude: city.longitude },
        events,
      },
      200,
      PUBLIC_CACHE,
    );
  } catch {
    return json({ error: "Events service unavailable" }, 502, NO_STORE);
  }
}

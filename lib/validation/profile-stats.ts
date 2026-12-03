import { z } from "zod";
import type {
  ProfileStatsDateRange,
  ProfileStatsEventResponse,
  ProfileStatsMetric,
  ProfileStatsOverviewResponse,
} from "types/api/profile-stats";
import { PagedResponseMetaSchema } from "./event";

const isCalendarDay = (value: string): boolean => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const DaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isCalendarDay, "not a calendar day");

const CountSchema = z.number().int().nonnegative();
const DateRangeSchema = z
  .object({ from: DaySchema, to: DaySchema })
  .refine(({ from, to }) => from <= to, "dates are inverted");

const CompleteSchema = z.object({ status: z.literal("complete"), count: CountSchema });
const PendingSchema = z.object({
  status: z.literal("pending"),
  expectedOn: DaySchema.optional(),
});
const UnavailableSchema = z.object({ status: z.literal("unavailable") });
const PartialTotalSchema = z.object({ status: z.literal("partial"), count: CountSchema });

const MetricSchema = z.discriminatedUnion("status", [
  CompleteSchema,
  PartialTotalSchema.extend({ coverage: DateRangeSchema.optional() }),
  PendingSchema,
  UnavailableSchema,
]);

// Unknown keys are stripped, so a coverage range on a total never reaches the UI.
const TotalMetricSchema = z.discriminatedUnion("status", [
  CompleteSchema,
  PartialTotalSchema,
  PendingSchema,
  UnavailableSchema,
]);

const EventSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  slug: z.string().nullable(),
  imageUrl: z.string().nullable(),
  startDate: DaySchema,
  endDate: DaySchema.nullable(),
  city: z.string().nullable(),
  phase: z.enum(["upcoming", "past"]),
  views: MetricSchema,
  websiteClicks: MetricSchema,
  favorites: CountSchema,
  coverageStart: DaySchema.optional(),
});

const WindowInfoSchema = z.object({
  window: DateRangeSchema,
  lastRefreshedAt: z.string().datetime({ offset: true }),
});

const OverviewSchema = WindowInfoSchema.extend({
  totals: z.object({
    views: TotalMetricSchema,
    websiteClicks: TotalMetricSchema,
    favorites: CountSchema,
  }),
  counts: z.object({ all: CountSchema, upcoming: CountSchema, past: CountSchema }),
  events: PagedResponseMetaSchema.extend({ content: z.array(EventSchema) }),
});

const EventResponseSchema = WindowInfoSchema.extend({ event: EventSchema });

const coverageInsideWindow = (
  window: ProfileStatsDateRange,
  metrics: ProfileStatsMetric[],
): boolean =>
  metrics.every(
    (metric) =>
      metric.status !== "partial" ||
      !metric.coverage ||
      (metric.coverage.from >= window.from && metric.coverage.to <= window.to),
  );

const COVERAGE_OUTSIDE_WINDOW = "coverage is outside the window";

/** Throws on anything the UI cannot render: the page shows its retry state. */
export const parseProfileStatsOverview = (
  input: unknown,
): ProfileStatsOverviewResponse =>
  OverviewSchema.refine(
    ({ window, totals, events }) =>
      coverageInsideWindow(window, [
        totals.views,
        totals.websiteClicks,
        ...events.content.flatMap((event) => [event.views, event.websiteClicks]),
      ]),
    COVERAGE_OUTSIDE_WINDOW,
  ).parse(input);

export const parseProfileStatsEvent = (
  input: unknown,
): ProfileStatsEventResponse =>
  EventResponseSchema.refine(
    ({ window, event }) =>
      coverageInsideWindow(window, [event.views, event.websiteClicks]),
    COVERAGE_OUTSIDE_WINDOW,
  ).parse(input);

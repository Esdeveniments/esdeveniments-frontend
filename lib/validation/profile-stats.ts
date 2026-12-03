import { z } from "zod";
import type {
  ProfileStatsEventResponse,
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

const MetricSchema = z
  .discriminatedUnion("status", [
  z.object({ status: z.literal("complete"), count: CountSchema }),
  z.object({
    status: z.literal("partial"),
    count: CountSchema,
    from: DaySchema,
    to: DaySchema,
  }),
  z.object({ status: z.literal("pending"), expectedOn: DaySchema.optional() }),
  z.object({ status: z.literal("unavailable") }),
  ])
  .refine(
    (metric) => metric.status !== "partial" || metric.from <= metric.to,
    "partial dates are inverted",
  );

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
  window: z
    .object({ from: DaySchema, to: DaySchema })
    .refine((window) => window.from <= window.to, "window is inverted"),
  lastRefreshedAt: z.string().datetime({ offset: true }),
});

const OverviewSchema = WindowInfoSchema.extend({
  totals: z.object({
    views: MetricSchema,
    websiteClicks: MetricSchema,
    favorites: CountSchema,
  }),
  counts: z.object({ all: CountSchema, upcoming: CountSchema, past: CountSchema }),
  events: PagedResponseMetaSchema.extend({ content: z.array(EventSchema) }),
});

const EventResponseSchema = WindowInfoSchema.extend({ event: EventSchema });

/** Throws on anything the UI cannot render: the page shows its retry state. */
export const parseProfileStatsOverview = (
  input: unknown,
): ProfileStatsOverviewResponse => OverviewSchema.parse(input);

export const parseProfileStatsEvent = (
  input: unknown,
): ProfileStatsEventResponse => EventResponseSchema.parse(input);

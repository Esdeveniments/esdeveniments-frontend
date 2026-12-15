import {
  ArrowTopRightOnSquareIcon,
  ChartBarIcon,
  MegaphoneIcon,
  PencilIcon,
} from "@heroicons/react/24/outline";
import { Link } from "@i18n/routing";
import Thumbnail from "@components/ui/common/image/Thumbnail";
import { formatStatsEventDates } from "@utils/profile-stats-dates";
import type { MyEventsRowProps } from "types/props";

const YMD_PREFIX_RE = /^\d{4}-\d{2}-\d{2}/;
const ICON_ACTION_CLASS =
  "flex-center h-10 w-10 shrink-0 rounded-input border border-border/70 bg-background text-foreground transition-colors duration-fast hover:bg-muted hover:text-foreground-strong focus-ring";

export default function MyEventsRow({
  event,
  status,
  locale,
  showStats,
  labels,
}: MyEventsRowProps) {
  const isPast = status === "past";
  const eventHref = `/e/${encodeURIComponent(event.slug)}`;
  const place = event.city?.name || event.location;
  const dateText = formatStatsEventDates(event.startDate, event.endDate, locale);
  const updatedDay =
    event.updatedAt && YMD_PREFIX_RE.test(event.updatedAt)
      ? formatStatsEventDates(event.updatedAt.slice(0, 10), null, locale)
      : null;

  return (
    <article
      className="card-bordered border-border/50 bg-background p-4 transition-colors duration-fast hover:border-border"
      data-testid="my-events-row"
    >
      <div className="flex flex-col gap-3 md:grid md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center md:gap-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <Link
            href={eventHref}
            tabIndex={-1}
            aria-hidden="true"
            className="shrink-0 rounded-card"
          >
            <Thumbnail
              image={event.imageUrl ?? undefined}
              label={event.title}
              muted={isPast}
            />
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="body-normal font-semibold text-foreground-strong line-clamp-2 min-w-0">
                <Link
                  href={eventHref}
                  className="hover:text-primary transition-colors rounded focus-ring"
                >
                  {event.title}
                </Link>
              </h2>
              {event.isPromoted &&
                (isPast ? (
                  <span className="badge-primary shrink-0">
                    {labels.promoted}
                  </span>
                ) : (
                  <Link
                    href={`/e/${encodeURIComponent(event.slug)}/promote`}
                    className="badge-primary shrink-0 hover:opacity-90 transition-opacity focus-ring"
                    data-testid="my-events-promote-link"
                  >
                    {labels.promoted}
                  </Link>
                ))}
            </div>
            {place && (
              <p className="body-small text-muted-foreground truncate mt-0.5">
                {place}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 md:gap-x-6">
          <div className="min-w-[6.5rem]">
            <p className="text-xs font-medium text-muted-foreground">
              {labels.dateLabel}
            </p>
            <p className="body-small font-medium text-foreground-strong tabular-nums">
              {dateText}
            </p>
          </div>
          {updatedDay && (
            <div className="hidden sm:block min-w-[6.5rem]">
              <p className="text-xs font-medium text-muted-foreground">
                {labels.updatedLabel}
              </p>
              <p className="body-small text-muted-foreground tabular-nums">
                {updatedDay}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {!isPast && !event.isPromoted && (
            <Link
              href={`/e/${encodeURIComponent(event.slug)}/promote`}
              className="btn-outline btn-sm whitespace-nowrap"
              data-testid="my-events-promote-link"
            >
              <MegaphoneIcon aria-hidden="true" className="h-4 w-4" />
              {labels.promote}
            </Link>
          )}
          <div className="flex items-center gap-1.5">
            <Link
              href={`/e/${encodeURIComponent(event.slug)}/edita`}
              className={ICON_ACTION_CLASS}
              aria-label={`${labels.edit}: ${event.title}`}
              title={labels.edit}
              data-testid="my-events-edit-link"
            >
              <PencilIcon aria-hidden="true" className="h-4 w-4" />
            </Link>
            {showStats && (
              <Link
                href={`/perfil/me/estadistiques/${encodeURIComponent(event.id)}`}
                className={ICON_ACTION_CLASS}
                aria-label={`${labels.stats}: ${event.title}`}
                title={labels.stats}
                data-testid="my-events-stats-link"
              >
                <ChartBarIcon aria-hidden="true" className="h-4 w-4" />
              </Link>
            )}
            <Link
              href={eventHref}
              className={ICON_ACTION_CLASS}
              aria-label={`${labels.view}: ${event.title}`}
              title={labels.view}
              data-testid="my-events-view-link"
            >
              <ArrowTopRightOnSquareIcon aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

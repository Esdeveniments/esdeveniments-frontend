import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";
import { formatShortDateRange } from "@utils/date-helpers";
import {
  actHasPage,
  formatDayHeading,
  formatShortDayChip,
  getActDisplayState,
  getTimeSlot,
  groupEditionDays,
  isAfterMidnightAct,
  isMultiDayAct,
  mainEdition,
} from "@utils/festa-major";
import { festaAnchorId, festaDayAnchorId } from "@utils/festa-major-paths";
import { stripFestaTitlePrefix } from "@utils/festa-major-name";
import type {
  FestaMajorAct,
  FestaMajorDayGroup,
  FestaMajorDayRailOption,
} from "types/festa-major";
import type { FestaMajorProgrammeProps } from "types/props";
import FestaMajorProgrammeControls from "./FestaMajorProgrammeControls";
import FestaMajorActTime from "./FestaMajorActTime";

/**
 * A festa's acts by festa day (nights run to 06:00): one section per festa
 * when there are several. With `showControls`, the primary edition's days sit
 * under a sticky day rail and a CSS-driven time-of-day filter.
 */
export default async function FestaMajorProgramme({
  id,
  title,
  editions,
  locale,
  today,
  calendarToday,
  mutePast = false,
  ownFestaLabel,
  now,
  showControls = false,
}: FestaMajorProgrammeProps) {
  const [t, tTime] = await Promise.all([
    getTranslations({ locale, namespace: "Pages.FestaMajor" }),
    getTranslations({ locale, namespace: "Utils.EventTime" }),
  ]);
  const nowInstant = now ?? new Date();
  // Act pages expire on calendar days, not festa days.
  const linkToday = calendarToday ?? today;
  const showEditionHeadings = editions.length > 1;
  const DayHeading = showEditionHeadings ? "h4" : "h3";
  const anchored = new Set<string>();
  // Legacy `#festa-<legacyKey>` aliases point at the edition they belonged to;
  // several festes can share a legacy key ("" is common), so render each once.
  const renderedAliases = new Set<string>();
  const aliasSpan = (aliasId: string) => {
    if (renderedAliases.has(aliasId)) return null;
    renderedAliases.add(aliasId);
    return (
      <span
        key={aliasId}
        id={aliasId}
        aria-hidden="true"
        className="block h-0 scroll-mt-16 nav:scroll-mt-sticky-offset"
      />
    );
  };

  const primary = showControls
    ? (editions.find((e) => e.end >= today) ?? mainEdition(editions))
    : null;

  const actTitle = (act: FestaMajorAct, muted: boolean) => {
    const linked = actHasPage(act, linkToday);
    const state = getActDisplayState(act, nowInstant);
    const isDimmed = muted && state === "past";
    const displayTitle = stripFestaTitlePrefix(act.title);
    const meta: ReactNode[] = [];
    if (act.location) meta.push(<span key="loc">{act.location}</span>);
    if (isAfterMidnightAct(act.startTime)) {
      meta.push(
        <span key="early" className="badge-default">
          {t("earlyMorning")}
        </span>,
      );
    }
    if (isMultiDayAct(act)) {
      meta.push(
        <span key="multi" className="badge-default">
          {formatShortDateRange(act.startDate, act.endDate, locale)}
        </span>,
      );
    }
    if (state === "live") {
      meta.push(
        <span
          key="live"
          className="inline-flex items-center gap-1 font-semibold text-primary-dark"
        >
          <span className="size-1.5 rounded-full bg-primary" aria-hidden="true" />
          {t("liveNow")}
        </span>,
      );
    }
    if (state === "started") {
      meta.push(
        <span key="started" className="badge-default">
          {t("alreadyStarted")}
        </span>,
      );
    }
    const content = (
      <>
        <FestaMajorActTime
          startTime={act.startTime}
          endTime={act.endTime}
          dimmed={isDimmed}
          consultLabel={tTime("consult")}
          untilText={(time) => t("timeUntil", { time })}
        />
        <span className="min-w-0">
          <span
            className={`block body-normal font-semibold leading-snug ${
              isDimmed ? "text-muted-foreground" : "text-foreground-strong"
            } ${linked ? "group-hover:text-primary transition-colors" : ""}`}
          >
            {displayTitle}
          </span>
          {meta.length > 0 && (
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 body-small text-muted-foreground">
              {meta}
            </span>
          )}
        </span>
      </>
    );
    const cls =
      "grid grid-cols-[56px_minmax(0,1fr)] lg:grid-cols-[72px_minmax(0,1fr)] gap-x-3 items-start";
    return linked ? (
      <LocalizedPressableAnchor
        href={`/e/${act.slug}`}
        locale={locale}
        className={`group ${cls}`}
        variant="inline"
        prefetch={false}
      >
        {content}
      </LocalizedPressableAnchor>
    ) : (
      <div className={cls}>{content}</div>
    );
  };

  const dayGroup = (
    group: FestaMajorDayGroup,
    muted: boolean,
    legacyKey?: string | null,
  ) => (
    <div
      key={group.day}
      id={group.anchorId}
      data-programme-day={group.day}
      className="stack gap-2 w-full scroll-mt-16 nav:scroll-mt-sticky-offset"
    >
      {legacyKey != null &&
        (() => {
          const alias = festaDayAnchorId(legacyKey, group.day);
          return alias !== group.anchorId ? aliasSpan(alias) : null;
        })()}
      <DayHeading className="heading-4 flex items-baseline justify-between gap-3">
        <time dateTime={group.day}>{formatDayHeading(group.day, locale)}</time>
        <span className="body-small text-muted-foreground font-normal tabular-nums">
          {t("actsCount", { count: group.acts.length })}
        </span>
      </DayHeading>
      {group.also.map((act) => {
        const linked = actHasPage(act, linkToday);
        const inner = (
          <>
            <span className="font-medium text-foreground">
              {t("alsoLabel")}
            </span>{" "}
            {stripFestaTitlePrefix(act.title)}
            {act.endDate > group.day &&
              `, ${t("untilDate", {
                date: formatShortDateRange(act.endDate, act.endDate, locale),
              })}`}
          </>
        );
        return (
          <p
            key={`also-${act.id}`}
            data-slot={getTimeSlot(act.startTime)}
            className="body-small text-muted-foreground"
          >
            {linked ? (
              <LocalizedPressableAnchor
                href={`/e/${act.slug}`}
                locale={locale}
                variant="inline"
                prefetch={false}
                className="hover:text-primary"
              >
                {inner}
              </LocalizedPressableAnchor>
            ) : (
              inner
            )}
          </p>
        );
      })}
      <ul className="w-full">
        {group.acts.map((act) => (
          <li
            key={act.id}
            data-slot={getTimeSlot(act.startTime)}
            className="border-b border-border/30 py-2.5 w-full"
          >
            {actTitle(act, muted)}
          </li>
        ))}
      </ul>
    </div>
  );

  const editionDays = (
    edition: (typeof editions)[number],
    isPrimary: boolean,
  ) => {
    const groups = groupEditionDays(edition);
    const foldPast =
      mutePast &&
      groups.some((g) => g.day < today) &&
      groups.some((g) => g.day >= today);
    const pastGroups = foldPast ? groups.filter((g) => g.day < today) : [];
    const liveGroups = foldPast ? groups.filter((g) => g.day >= today) : groups;
    const body = (
      <>
        {pastGroups.length > 0 && (
          <details
            className="details-animated group w-full rounded-card border border-border/50 bg-background"
            data-testid="festa-past-days"
          >
            <summary className="body-small text-muted-foreground cursor-pointer px-3 py-2">
              {t("pastDaysToggle", { count: pastGroups.length })}
            </summary>
            <div className="stack gap-4 w-full px-3 pb-3">
              {pastGroups.map((g) => dayGroup(g, true, edition.legacyKey))}
            </div>
          </details>
        )}
        {liveGroups.map((g) => dayGroup(g, mutePast, edition.legacyKey))}
      </>
    );
    if (!isPrimary || !id) return body;
    const railDays = groups.some((g) => g.day >= today)
      ? groups.filter((g) => g.day >= today)
      : groups;
    const options: FestaMajorDayRailOption[] = railDays.map((g) => ({
      day: g.day,
      anchorId: g.anchorId,
      label: formatShortDayChip(g.day, locale),
      count: g.acts.length,
      isToday: g.day === today,
      isPast: g.day < today,
    }));
    const distinctSlots = new Set(
      groups
        .flatMap((g) => g.acts.map((act) => getTimeSlot(act.startTime)))
        .filter(Boolean),
    );
    if (options.length <= 1 && distinctSlots.size < 2) return body;
    return (
      <FestaMajorProgrammeControls
        days={options}
        hasSlots={distinctSlots.size >= 2}
        programmeAnchorId={id}
      >
        {body}
      </FestaMajorProgrammeControls>
    );
  };

  return (
    <section
      id={id}
      className="stack gap-6 w-full scroll-mt-4 nav:scroll-mt-20"
    >
      <h2 className="heading-2">{title}</h2>
      {editions.map((edition) => {
        const dates = formatShortDateRange(edition.start, edition.end, locale);
        const anchor =
          id && !anchored.has(edition.key) ? festaAnchorId(edition.key) : null;
        if (anchor) anchored.add(edition.key);
        const legacyAnchor =
          edition.legacyKey != null &&
          festaAnchorId(edition.legacyKey) !== anchor &&
          festaAnchorId(edition.legacyKey) !== festaAnchorId(edition.key)
            ? festaAnchorId(edition.legacyKey)
            : null;
        const isPrimary = primary === edition;
        return (
          <div
            key={`${edition.key}-${edition.start}`}
            id={anchor ?? undefined}
            className="stack gap-4 w-full scroll-mt-4 nav:scroll-mt-20"
          >
            {legacyAnchor && aliasSpan(legacyAnchor)}
            {showEditionHeadings && (
              <h3 className="heading-3">
                {edition.label ?? ownFestaLabel}
                {dates && (
                  <span className="body-normal text-muted-foreground">
                    {" "}
                    · {dates}
                  </span>
                )}
              </h3>
            )}
            {editionDays(edition, isPrimary)}
          </div>
        );
      })}
    </section>
  );
}

import { isUntimedAct } from "@utils/festa-major";
import type { FestaMajorActTimeProps } from "types/props";

/** The left time column of a programme act row: start, optional "a HH:mm" end. */
export default function FestaMajorActTime({
  startTime,
  endTime,
  dimmed = false,
  consultLabel,
  untilText,
}: FestaMajorActTimeProps) {
  return (
    <span className="tabular-nums">
      {isUntimedAct(startTime) ? (
        <span className="block text-xs text-muted-foreground leading-snug">
          {consultLabel}
        </span>
      ) : (
        <>
          <span
            className={`block text-sm font-semibold leading-snug ${
              dimmed ? "text-muted-foreground" : "text-foreground-strong"
            }`}
          >
            {startTime!.slice(0, 5)}
          </span>
          {endTime && endTime.slice(0, 5) !== "00:00" && (
            <span className="block text-xs font-normal text-muted-foreground">
              {untilText(endTime.slice(0, 5))}
            </span>
          )}
        </>
      )}
    </span>
  );
}

import SitemapBreadcrumb from "@components/ui/sitemap/SitemapBreadcrumb";
import type { HubHeaderProps } from "types/props";

/** Left-aligned directory hub header: breadcrumb minus the current page, title, lead, stats. */
export default function HubHeader({
  breadcrumbs,
  title,
  lead,
  stats,
}: HubHeaderProps) {
  return (
    <div className="stack gap-2 w-full">
      <SitemapBreadcrumb items={breadcrumbs.slice(0, -1)} linkLast />
      <header className="stack gap-2">
        <h1 className="heading-1 text-foreground-strong">{title}</h1>
        {lead && (
          <p className="body-large text-muted-foreground max-w-2xl">{lead}</p>
        )}
        {stats && (
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 body-small text-muted-foreground">
            {stats}
          </div>
        )}
      </header>
    </div>
  );
}

import PressableAnchor from "@components/ui/primitives/PressableAnchor";
import type { SitemapBreadcrumbProps } from "types/common";

/**
 * Reusable breadcrumb navigation for sitemap pages
 * Follows design system conventions for typography and colors
 */
export default function SitemapBreadcrumb({
  items,
  linkLast = false,
}: SitemapBreadcrumbProps) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className="w-full">
      <ol className="flex-start gap-2 body-small text-muted-foreground">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;

          return (
            <li key={item.url} className="flex-start gap-2">
              {!isLast || linkLast ? (
                <PressableAnchor
                  href={item.url}
                  className="hover:text-foreground transition-colors"
                  variant="inline"
                  prefetch={false}
                >
                  {item.name}
                </PressableAnchor>
              ) : (
                <span className="text-foreground">{item.name}</span>
              )}
              {!isLast && (
                <span className="text-muted-foreground" aria-hidden="true">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

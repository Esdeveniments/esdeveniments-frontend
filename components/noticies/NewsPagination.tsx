import { getTranslations } from "next-intl/server";
import Pagination from "@components/ui/common/Pagination";
import type { NewsPaginationProps } from "types/props";
import { getLocaleSafely } from "@utils/i18n-seo";
import { buildNewsPageHref } from "@utils/news-helpers";

// Plain links (not "load more"), so crawlers reach every article.
export default async function NewsPagination({
  basePath,
  page,
  totalPages,
}: NewsPaginationProps) {
  if (totalPages <= 1 || page > totalPages) return null;

  const locale = await getLocaleSafely();
  const t = await getTranslations({ locale, namespace: "Components.NewsList" });

  return (
    <Pagination
      label={t("paginationLabel")}
      position={t("pageOf", { page, total: totalPages })}
      showNavigationProgress
      previous={
        page > 1
          ? { href: buildNewsPageHref(basePath, page - 1), label: t("prev") }
          : undefined
      }
      next={
        page < totalPages
          ? { href: buildNewsPageHref(basePath, page + 1), label: t("next") }
          : undefined
      }
    />
  );
}

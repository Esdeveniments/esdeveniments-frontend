import { useTranslations } from "next-intl";
import HubLink from "@components/ui/common/HubLink";
import { festivityPath, getFestivityType } from "@utils/festivity";
import { FESTIVITY_SLUGS } from "@config/festivities";
import type { FestivitySlug } from "types/festivity";
import type { FestivityHubLinkProps } from "types/props";

/** On a tagged event: links to the festivity collections the backend put it in. */
export default function FestivityHubLink({
  festivitySlugs = [],
}: FestivityHubLinkProps) {
  const t = useTranslations("Pages.Festivity");
  return festivitySlugs
    .filter((slug): slug is FestivitySlug =>
      (FESTIVITY_SLUGS as readonly string[]).includes(slug),
    )
    .map((slug) => {
      const type = getFestivityType(slug);
      return (
        <HubLink
          key={type.slug}
          href={festivityPath(type.slug)}
          label={t(`types.${type.messageKey}.eventLink`)}
          analyticsEventName="festivity_hub_click"
        />
      );
    });
}

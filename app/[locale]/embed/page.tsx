import { Suspense } from "react";
import type { Metadata, NextPage } from "next";
import { getTranslations } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { getSiteUrl, siteUrl } from "@config/index";
import { fetchPlaces } from "@lib/api/places";
import { fetchCategories } from "@lib/api/categories";
import {
  buildPageMeta,
  generateBreadcrumbList,
} from "@components/partials/seo-meta";
import JsonLdServer from "@components/partials/JsonLdServer";
import { toLocalizedUrl } from "@utils/i18n-seo";
import { requireLocale } from "@lib/i18n/require-locale";
import EmbedBuilderClient from "@components/ui/embed/EmbedBuilderClient";
import type { AppLocale } from "types/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const locale = requireLocale(await rootLocale());
  const t = await getTranslations({ locale, namespace: "App.Embed" });
  return buildPageMeta({
    title: t("metaTitle"),
    description: t("metaDescription"),
    canonical: toLocalizedUrl("/embed", locale),
    locale,
  });
}

async function EmbedBuilderLoader({ locale }: { locale: AppLocale }) {
  const [places, categories] = await Promise.all([
    fetchPlaces().catch(() => []),
    fetchCategories().catch(() => []),
  ]);

  return (
    <EmbedBuilderClient
      places={places}
      categories={categories}
      siteOrigin={getSiteUrl()}
      initialLocale={locale}
    />
  );
}

function EmbedBuilderFallback() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
      <div className="lg:col-span-5 stack gap-4">
        <div className="h-44 rounded-card bg-muted" />
        <div className="h-72 rounded-card bg-muted" />
      </div>
      <div className="lg:col-span-7 stack gap-4">
        <div className="h-96 rounded-card bg-muted" />
        <div className="h-44 rounded-card bg-muted" />
      </div>
    </div>
  );
}

const EmbedPage: NextPage = async () => {
  const locale = requireLocale(await rootLocale());
  const [t, tNav] = await Promise.all([
    getTranslations({ locale, namespace: "App.Embed" }),
    getTranslations({ locale, namespace: "Components.Navbar.navigation" }),
  ]);
  const pageUrl = toLocalizedUrl("/embed", locale);

  const schema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "@id": `${pageUrl}#app`,
    name: t("metaTitle"),
    url: pageUrl,
    description: t("metaDescription"),
    applicationCategory: "WebApplication",
    operatingSystem: "Any",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "EUR",
    },
    provider: { "@id": `${siteUrl}#organization` },
  };

  const breadcrumbs = generateBreadcrumbList([
    { name: tNav("home"), url: toLocalizedUrl("/", locale) },
    { name: t("heading"), url: pageUrl },
  ]);

  const faqKeys = ["free", "platforms", "colors", "updates"] as const;
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqKeys.map((key) => ({
      "@type": "Question",
      name: t(`faq.items.${key}.question`),
      acceptedAnswer: {
        "@type": "Answer",
        text: t(`faq.items.${key}.answer`),
      },
    })),
  };

  return (
    <>
      <JsonLdServer id="embed-page-schema" data={schema} />
      <JsonLdServer id="embed-faq-schema" data={faqSchema} />
      {breadcrumbs && (
        <JsonLdServer id="embed-breadcrumb-schema" data={breadcrumbs} />
      )}
      <div className="container py-section-y">
        <div className="stack gap-8">
          <header className="stack gap-2 max-w-3xl">
            <span className="badge-primary w-fit">{t("badge")}</span>
            <h1 className="heading-1 text-foreground-strong">
              {t("heading")}
            </h1>
            <p className="body-large text-muted-foreground">{t("intro")}</p>
          </header>

          <Suspense fallback={<EmbedBuilderFallback />}>
            <EmbedBuilderLoader locale={locale} />
          </Suspense>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-border">
            <div className="card-bordered bg-background border-border">
              <div className="card-body stack gap-1.5">
                <h2 className="heading-4 text-foreground-strong">
                  {t("benefitAutoTitle")}
                </h2>
                <p className="body-small text-muted-foreground">
                  {t("benefitAutoBody")}
                </p>
              </div>
            </div>
            <div className="card-bordered bg-background border-border">
              <div className="card-body stack gap-1.5">
                <h2 className="heading-4 text-foreground-strong">
                  {t("benefitFreshTitle")}
                </h2>
                <p className="body-small text-muted-foreground">
                  {t("benefitFreshBody")}
                </p>
              </div>
            </div>
            <div className="card-bordered bg-background border-border">
              <div className="card-body stack gap-1.5">
                <h2 className="heading-4 text-foreground-strong">
                  {t("benefitUniversalTitle")}
                </h2>
                <p className="body-small text-muted-foreground">
                  {t("benefitUniversalBody")}
                </p>
              </div>
            </div>
          </section>

          <section
            data-testid="embed-faq-section"
            aria-labelledby="embed-faq-heading"
            className="pt-6 border-t border-border"
          >
            <div className="stack gap-4 max-w-3xl">
              <h2
                id="embed-faq-heading"
                className="heading-2 text-foreground-strong"
              >
                {t("faq.title")}
              </h2>
              <div className="stack gap-3">
                {faqKeys.map((key) => (
                  <details
                    key={key}
                    className="details-animated card-bordered card-body group"
                  >
                    <summary className="heading-4 cursor-pointer list-none flex justify-between items-center gap-3 text-foreground-strong">
                      <span>{t(`faq.items.${key}.question`)}</span>
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground shrink-0 group-open:rotate-180 transition-transform duration-normal ease-out-strong"
                      >
                        ▼
                      </span>
                    </summary>
                    <p className="body-normal text-muted-foreground mt-3">
                      {t(`faq.items.${key}.answer`)}
                    </p>
                  </details>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
};

export default EmbedPage;

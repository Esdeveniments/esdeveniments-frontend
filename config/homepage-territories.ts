import type { HomepageTerritoryItem } from "types/common";

export const HOMEPAGE_CAPITALS: readonly HomepageTerritoryItem[] = [
  { slug: "barcelona", label: "Barcelona", type: "town" },
  { slug: "girona", label: "Girona", type: "town" },
  { slug: "tarragona", label: "Tarragona", type: "town" },
  { slug: "lleida", label: "Lleida", type: "town" },
] as const;

export const HOMEPAGE_TERRITORIES: readonly HomepageTerritoryItem[] = [
  ...HOMEPAGE_CAPITALS,
  { slug: "maresme", label: "Maresme", type: "region" },
  { slug: "valles-oriental", label: "Vallès Oriental", type: "region" },
  { slug: "valles-occidental", label: "Vallès Occidental", type: "region" },
  { slug: "baix-llobregat", label: "Baix Llobregat", type: "region" },
  { slug: "osona", label: "Osona", type: "region" },
  { slug: "alt-emporda", label: "Alt Empordà", type: "region" },
] as const;

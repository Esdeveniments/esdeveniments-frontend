import type { HomepageTerritoryItem } from "types/common";

export const HOMEPAGE_TERRITORIES: readonly HomepageTerritoryItem[] = [
  { slug: "barcelona", label: "Barcelona", type: "town", scopeKey: "capital" },
  { slug: "girona", label: "Girona", type: "town", scopeKey: "capital" },
  { slug: "tarragona", label: "Tarragona", type: "town", scopeKey: "capital" },
  { slug: "lleida", label: "Lleida", type: "town", scopeKey: "capital" },
  { slug: "maresme", label: "Maresme", type: "region", scopeKey: "comarca" },
  {
    slug: "valles-oriental",
    label: "Vallès Oriental",
    type: "region",
    scopeKey: "comarca",
  },
  {
    slug: "valles-occidental",
    label: "Vallès Occidental",
    type: "region",
    scopeKey: "comarca",
  },
  {
    slug: "baix-llobregat",
    label: "Baix Llobregat",
    type: "region",
    scopeKey: "comarca",
  },
  { slug: "osona", label: "Osona", type: "region", scopeKey: "comarca" },
  {
    slug: "alt-emporda",
    label: "Alt Empordà",
    type: "region",
    scopeKey: "comarca",
  },
] as const;

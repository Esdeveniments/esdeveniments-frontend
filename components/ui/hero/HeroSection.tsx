"use client";

import { HeroProvider } from "./HeroContext";
import HeroSearch from "./HeroSearch";
import DateQuickFilters from "./DateQuickFilters";

export default function HeroSection({ subTitle }: { subTitle?: string }) {
  return (
    <HeroProvider>
      <HeroSearch subTitle={subTitle} />
      <DateQuickFilters />
    </HeroProvider>
  );
}

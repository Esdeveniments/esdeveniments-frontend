import HomeHero from "@components/ui/hero/HomeHero";
import HeroSectionSkeleton from "@components/ui/hero/HeroSectionSkeleton";
import HomeEventsSkeleton from "./HomeEventsSkeleton";
import type { HomePageSkeletonProps } from "types/props";

export default function HomePageSkeleton({ heroCopy }: HomePageSkeletonProps) {
  return (
    <div className="w-full bg-background" data-testid="home-page-skeleton">
      <HomeHero>
        <HeroSectionSkeleton copy={heroCopy} />
      </HomeHero>

      <div
        className="border-b border-border/50 bg-background animate-pulse"
        aria-hidden="true"
      >
        <div className="container py-3">
          <div className="flex items-center gap-2 overflow-hidden py-0.5">
            {Array.from({ length: 7 }).map((_, index) => (
              <div
                key={index}
                className="h-9 w-28 sm:w-32 shrink-0 rounded-badge bg-border/40"
              />
            ))}
          </div>
        </div>
      </div>

      <HomeEventsSkeleton />
    </div>
  );
}

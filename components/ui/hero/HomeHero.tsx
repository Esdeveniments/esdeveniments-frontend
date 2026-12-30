import type { HomeHeroProps } from "types/props";

// Shared by the home page and its loading skeleton so the above-the-fold
// hero header and search bar paint identically before the backend answers.
export default function HomeHero({ children }: HomeHeroProps) {
  return (
    <div className="bg-muted/50 border-b border-border/50 py-6 sm:py-8">
      <div className="container">{children}</div>
    </div>
  );
}

import type { ReactNode } from "react";
import RouteClientMessages from "@components/partials/RouteClientMessages";

export default function EmbedLayout({ children }: { children: ReactNode }) {
  return <RouteClientMessages scope="embed">{children}</RouteClientMessages>;
}

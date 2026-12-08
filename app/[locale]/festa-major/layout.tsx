import RouteClientMessages from "@components/partials/RouteClientMessages";

export default function FestaMajorLayout({
  children,
}: LayoutProps<"/[locale]/festa-major">) {
  return (
    <RouteClientMessages scope="directory">{children}</RouteClientMessages>
  );
}

import RouteClientMessages from "@components/partials/RouteClientMessages";

export default function FestivityLayout({
  children,
}: LayoutProps<"/[locale]/fires-de-nadal">) {
  return (
    <RouteClientMessages scope="directory">{children}</RouteClientMessages>
  );
}

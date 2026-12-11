import RouteClientMessages from "@components/partials/RouteClientMessages";

export default function FestivitiesLayout({
  children,
}: LayoutProps<"/[locale]">) {
  return (
    <RouteClientMessages scope="directory">{children}</RouteClientMessages>
  );
}

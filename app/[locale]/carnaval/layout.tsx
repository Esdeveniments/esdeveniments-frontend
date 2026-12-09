import RouteClientMessages from "@components/partials/RouteClientMessages";

export default function FestivityLayout({
  children,
}: LayoutProps<"/[locale]/carnaval">) {
  return (
    <RouteClientMessages scope="directory">{children}</RouteClientMessages>
  );
}

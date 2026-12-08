import RouteClientMessages from "@components/partials/RouteClientMessages";

export default function FestivityLayout({
  children,
}: LayoutProps<"/[locale]/cavalcades-de-reis">) {
  return (
    <RouteClientMessages scope="directory">{children}</RouteClientMessages>
  );
}

import RouteClientMessages from "@components/partials/RouteClientMessages";

export default function FestivityLayout({
  children,
}: LayoutProps<"/[locale]/pessebres-vivents">) {
  return (
    <RouteClientMessages scope="directory">{children}</RouteClientMessages>
  );
}

import RouteClientMessages from "@components/partials/RouteClientMessages";

export default function FestesMajorsLayout({
  children,
}: LayoutProps<"/[locale]/festes-majors">) {
  return (
    <RouteClientMessages scope="directory">{children}</RouteClientMessages>
  );
}

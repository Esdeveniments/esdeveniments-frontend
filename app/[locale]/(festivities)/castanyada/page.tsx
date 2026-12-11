import FestivityPageView from "@components/ui/festivity/FestivityPageView";
import { buildFestivityMetadata } from "@lib/seo/festivity";

export function generateMetadata() {
  return buildFestivityMetadata("castanyada");
}

export default function Page() {
  return <FestivityPageView slug="castanyada" />;
}

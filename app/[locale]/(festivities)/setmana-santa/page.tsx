import FestivityPageView from "@components/ui/festivity/FestivityPageView";
import { buildFestivityMetadata } from "@lib/seo/festivity";

export function generateMetadata() {
  return buildFestivityMetadata("setmana-santa");
}

export default function Page() {
  return <FestivityPageView slug="setmana-santa" />;
}

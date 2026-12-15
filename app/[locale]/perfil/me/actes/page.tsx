import { Suspense } from "react";
import MyEventsCatalogSkeleton from "@components/ui/account/MyEventsCatalogSkeleton";
import MyEventsGate from "./MyEventsGate";

export default function MyEventsPage() {
  return (
    <Suspense fallback={<MyEventsCatalogSkeleton />}>
      <MyEventsGate status="upcoming" />
    </Suspense>
  );
}

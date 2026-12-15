import { Suspense } from "react";
import MyEventsCatalogSkeleton from "@components/ui/account/MyEventsCatalogSkeleton";
import MyEventsGate from "../MyEventsGate";

export default function MyPastEventsPage() {
  return (
    <Suspense fallback={<MyEventsCatalogSkeleton />}>
      <MyEventsGate status="past" />
    </Suspense>
  );
}

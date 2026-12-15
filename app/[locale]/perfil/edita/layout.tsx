import type { ReactNode } from "react";
import RouteClientMessages from "@components/partials/RouteClientMessages";
import AccountShell from "@components/ui/account/AccountShell";

export default function EditProfileLayout({ children }: { children: ReactNode }) {
  return (
    <RouteClientMessages scope="editProfile">
      <AccountShell active="profile">{children}</AccountShell>
    </RouteClientMessages>
  );
}

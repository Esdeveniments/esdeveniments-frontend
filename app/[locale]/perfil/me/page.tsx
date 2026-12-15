import { locale as rootLocale } from "next/root-params";
import { redirect } from "@i18n/routing";
import type { AppLocale } from "types/i18n";

export default async function AccountRootPage() {
  const locale = (await rootLocale()) as AppLocale;
  redirect({ href: "/perfil/me/actes", locale });
}

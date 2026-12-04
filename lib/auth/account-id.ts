import type { AuthUser } from "types/auth";

export function getAuthAccountId(user: AuthUser): string {
  return user.logtoId ?? user.id;
}

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AuthUser } from "types/auth";
import type { NavbarLabels } from "types/props";

const OWNER_ID = "ff3da805-08f2-4fd0-acd5-6372344aa339";

let authUser: AuthUser | null = null;
let pathname = "/";
let locale = "ca";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

vi.mock("next-intl", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next-intl")>()),
  useLocale: () => locale,
}));

vi.mock("@i18n/routing", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@components/ui/common/link", () => ({
  default: ({ children, href, ...props }: { children: ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@components/ui/primitives/PressableLink", () => ({
  default: ({ children, href, ...props }: { children: ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@components/ui/common/navbar/LanguageSwitcher", () => ({
  default: () => null,
}));

vi.mock("@components/hooks/useAuth", () => ({
  useAuth: () => ({
    user: authUser,
    isAuthenticated: !!authUser,
    isLoading: false,
    logout: vi.fn(),
  }),
}));

import NavbarClient from "@components/ui/common/navbar/NavbarClient";

const labels: NavbarLabels = {
  logoAlt: "Esdeveniments",
  home: "Inici",
  agenda: "Agenda",
  favorites: "Preferits",
  publish: "Publica",
  news: "Notícies",
  mobilePublishLabel: "Publica",
  login: "Inicia sessió",
  loginShort: "Entra",
  logout: "Tanca sessió",
  userMenu: "Menú d'usuari",
  myProfile: "El meu perfil",
  incompleteProfile: "Sessió incompleta",
};

describe("NavbarClient profile link", () => {
  beforeEach(() => {
    authUser = null;
    pathname = "/";
    locale = "ca";
  });

  it("links to /perfil/edita when the profile isn't completed yet", () => {
    authUser = {
      id: OWNER_ID,
      email: "a@b.com",
      name: "A",
      username: "user-4b34dd41",
      profileCompleted: false,
    };
    render(<NavbarClient navigation={[]} labels={labels} />);
    expect(
      screen.getByTestId("desktop-avatar-link").getAttribute("href")
    ).toBe("/perfil/edita");
    expect(screen.queryByTestId("user-dropdown-menu")).toBeNull();
    expect(
      screen.getByTestId("mobile-avatar-link").getAttribute("href")
    ).toBe("/perfil/edita");
  });

  it("links to /perfil/me/actes once the profile is completed", () => {
    authUser = {
      id: OWNER_ID,
      email: "a@b.com",
      name: "A",
      username: "alba",
      profileCompleted: true,
    };
    render(<NavbarClient navigation={[]} labels={labels} />);
    expect(
      screen.getByTestId("desktop-avatar-link").getAttribute("href")
    ).toBe("/perfil/me/actes");
    expect(screen.queryByTestId("user-dropdown-menu")).toBeNull();
    expect(
      screen.getByTestId("mobile-avatar-link").getAttribute("href")
    ).toBe("/perfil/me/actes");
  });

  it("links to /perfil/me/actes when profileCompleted is undefined (transient enrichment blip)", () => {
    authUser = {
      id: OWNER_ID,
      email: "a@b.com",
      name: "A",
      username: "alba",
      profileCompleted: undefined,
    };
    render(<NavbarClient navigation={[]} labels={labels} />);
    expect(
      screen.getByTestId("desktop-avatar-link").getAttribute("href")
    ).toBe("/perfil/me/actes");
    expect(screen.queryByTestId("user-dropdown-menu")).toBeNull();
    expect(
      screen.getByTestId("mobile-avatar-link").getAttribute("href")
    ).toBe("/perfil/me/actes");
  });

  it("sends the mobile avatar to /perfil/edita instead of home when no usable slug exists", () => {
    // getProfileSlug (utils/user-helpers.ts) rejects an email-shaped
    // username/name — profileHref ends up null even though the user is
    // authenticated and profileCompleted isn't explicitly false. Landing on
    // "/" here would strand the user with no way back to their account.
    authUser = {
      id: OWNER_ID,
      email: "a@b.com",
      name: "a@b.com",
      username: "a@b.com",
      profileCompleted: true,
    };
    render(<NavbarClient navigation={[]} labels={labels} />);

    expect(
      screen.getByTestId("mobile-avatar-link").getAttribute("href")
    ).toBe("/perfil/edita");
  });

  it("uses the same edit-profile fallback on desktop when no usable slug exists", () => {
    authUser = {
      id: OWNER_ID,
      email: "a@b.com",
      name: "a@b.com",
      username: "a@b.com",
      profileCompleted: true,
    };
    render(<NavbarClient navigation={[]} labels={labels} />);

    expect(
      screen.getByTestId("desktop-avatar-link").getAttribute("href")
    ).toBe("/perfil/edita");
  });

  it("falls back to the desktop login link when the session is only partially enriched", () => {
    authUser = {
      id: OWNER_ID,
      email: "a@b.com",
      name: "A",
      username: "alba",
      profileCompleted: true,
      profileEnrichmentFailed: "auth",
    };
    render(<NavbarClient navigation={[]} labels={labels} />);

    expect(
      screen.getByTestId("mobile-login-link").getAttribute("href")
    ).toBe("/iniciar-sessio");
    expect(
      screen.getByTestId("desktop-login-link").getAttribute("href")
    ).toBe("/iniciar-sessio");
    expect(screen.queryByTestId("mobile-avatar-link")).toBeNull();
    expect(screen.queryByTestId("desktop-avatar-link")).toBeNull();
  });

  it("shows the mobile login link, not the avatar, when signed out", () => {
    authUser = null;
    render(<NavbarClient navigation={[]} labels={labels} />);

    expect(
      screen.getByTestId("mobile-login-link").getAttribute("href")
    ).toBe("/iniciar-sessio");
    expect(screen.queryByTestId("mobile-avatar-link")).toBeNull();
    expect(screen.queryByTestId("desktop-avatar-link")).toBeNull();
  });

  it("shows a visible login label so the button isn't icon-only", () => {
    render(<NavbarClient navigation={[]} labels={labels} />);

    expect(screen.getByTestId("mobile-login-link")).toHaveTextContent(labels.loginShort);
  });

  it("sends users back to the current page, keeping the locale prefix", () => {
    pathname = "/barcelona/avui";
    locale = "es";
    render(<NavbarClient navigation={[]} labels={labels} />);

    const expected = `/iniciar-sessio?redirect=${encodeURIComponent("/es/barcelona/avui")}`;
    expect(screen.getByTestId("mobile-login-link").getAttribute("href")).toBe(expected);
    expect(screen.getByTestId("desktop-login-link").getAttribute("href")).toBe(expected);
  });

  it("omits the locale prefix for the default locale", () => {
    pathname = "/e/concert-123";
    render(<NavbarClient navigation={[]} labels={labels} />);

    expect(screen.getByTestId("mobile-login-link").getAttribute("href")).toBe(
      `/iniciar-sessio?redirect=${encodeURIComponent("/e/concert-123")}`
    );
  });
});

describe("NavbarClient bottom bar Favoritos", () => {
  beforeEach(() => {
    authUser = null;
  });

  it("always links to /preferits, signed in or out", () => {
    authUser = null;
    const { unmount } = render(<NavbarClient navigation={[]} labels={labels} />);
    expect(
      screen.getByLabelText(labels.favorites).getAttribute("href")
    ).toBe("/preferits");
    unmount();

    authUser = {
      id: OWNER_ID,
      email: "a@b.com",
      name: "A",
      username: "alba",
      profileCompleted: true,
    };
    render(<NavbarClient navigation={[]} labels={labels} />);
    expect(
      screen.getByLabelText(labels.favorites).getAttribute("href")
    ).toBe("/preferits");
  });
});

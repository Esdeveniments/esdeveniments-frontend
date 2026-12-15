import { afterEach, describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import type { AuthUser } from "types/auth";
import type { NavbarLabels } from "types/props";
import { SIGNED_IN_HINT_KEY } from "@utils/constants";

let authLoading = false;
let authenticated = true;

const authUser: AuthUser = {
  id: "ff3da805-08f2-4fd0-acd5-6372344aa339",
  email: "a@b.com",
  name: "A",
  username: "alba",
  avatarUrl: "https://res.cloudinary.com/example/avatars/alba.webp",
  profileCompleted: true,
};

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

vi.mock("@i18n/routing", () => ({
  usePathname: () => "/",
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
  default: () => <button type="button" data-testid="language-switcher">CA</button>,
}));

vi.mock("@components/hooks/useAuth", () => ({
  useAuth: () => ({
    user: authenticated ? authUser : null,
    isAuthenticated: authenticated,
    isLoading: authLoading,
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

describe("NavbarClient avatar", () => {
  afterEach(() => {
    authLoading = false;
    authenticated = true;
    localStorage.clear();
  });

  it("keeps the logo at its aspect ratio and uses the compact layout below the nav breakpoint", () => {
    render(<NavbarClient navigation={[]} labels={labels} />);
    const logo = screen.getByAltText(labels.logoAlt);
    const navbar = document.getElementById("site-navbar");

    expect(logo).toHaveClass("!h-auto", "aspect-[190/18]");
    expect(navbar).toHaveClass("nav:sticky", "site-navbar-safe-area");
    expect(screen.getByTestId("navbar-top-row")).toHaveClass("px-section-x", "nav:px-0");
    expect(screen.getByTestId("compact-navbar-actions")).toHaveClass("nav:hidden", "shrink-0");
    expect(screen.getByTestId("desktop-navbar-actions")).toHaveClass("hidden", "nav:flex");
    const mobileBottomNav = screen.getByTestId("mobile-bottom-nav");
    expect(mobileBottomNav).toHaveClass("mobile-bottom-nav", "nav:hidden");
    expect(mobileBottomNav).not.toHaveClass("h-16");

    const mobileAvatar = screen.getByTestId("mobile-avatar-link");
    expect(mobileAvatar).toHaveAttribute("href", "/perfil/me/actes");
    expect(mobileAvatar).not.toHaveClass("text-primary", "border-b-2", "border-primary");
  });

  it("reserves the auth action slot while authentication is loading", () => {
    authLoading = true;
    render(<NavbarClient navigation={[]} labels={labels} />);

    const compactActions = screen.getByTestId("compact-navbar-actions");
    expect(compactActions.querySelector('[data-testid="language-switcher"]')).toBeInTheDocument();
    const slot = screen.getByTestId("mobile-auth-slot");
    expect(slot).toHaveClass("btn-outline", "btn-sm", "invisible");
    expect(slot).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByTestId("mobile-avatar-link")).toBeNull();
    expect(screen.queryByTestId("mobile-login-link")).toBeNull();
    // Hidden unless SIGNED_IN_HINT_SCRIPT marked <html>; see styles/globals.css.
    for (const id of ["mobile-avatar-skeleton", "desktop-avatar-skeleton"]) {
      const skeleton = screen.getByTestId(id);
      expect(skeleton).toHaveClass("auth-slot-skeleton", "hidden");
      expect(skeleton).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("remembers whether this browser shows the avatar, for the next page's first paint", () => {
    authLoading = true;
    localStorage.setItem(SIGNED_IN_HINT_KEY, "1");
    const { rerender } = render(<NavbarClient navigation={[]} labels={labels} />);
    expect(localStorage.getItem(SIGNED_IN_HINT_KEY)).toBe("1");

    authLoading = false;
    authenticated = false;
    rerender(<NavbarClient navigation={[]} labels={labels} />);
    expect(localStorage.getItem(SIGNED_IN_HINT_KEY)).toBeNull();

    authenticated = true;
    rerender(<NavbarClient navigation={[]} labels={labels} />);
    expect(localStorage.getItem(SIGNED_IN_HINT_KEY)).toBe("1");
  });

  it("keeps the avatar photo on the skeleton color while it downloads", () => {
    render(<NavbarClient navigation={[]} labels={labels} />);
    const img = screen.getByTestId("desktop-avatar-link").querySelector("img");
    expect(img).toHaveAttribute("src", authUser.avatarUrl);
    expect(img).toHaveClass("bg-border/40");
  });

  it("gives the avatar toggle a visible focus ring, matching every other nav control", () => {
    render(<NavbarClient navigation={[]} labels={labels} />);
    const avatarLink = screen.getByTestId("desktop-avatar-link");
    expect(avatarLink).toHaveAttribute("href", "/perfil/me/actes");
    expect(avatarLink).toHaveClass("focus-visible:ring-2", "focus-visible:ring-primary");
  });
});

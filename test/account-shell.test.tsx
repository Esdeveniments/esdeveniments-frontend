import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { AccountSidebarLabels } from "types/props";

type TestUser = {
  id?: string;
  name?: string;
  username?: string;
  avatarUrl?: string;
  profileCompleted?: boolean;
  profileEnrichmentFailed?: "auth";
};

let auth: {
  isAuthenticated: boolean;
  isLoading: boolean;
  user?: TestUser | null;
} = { isAuthenticated: false, isLoading: false, user: null };

vi.mock("@components/hooks/useAuth", () => ({
  useAuth: () => auth,
}));

import AccountShellClient from "@components/ui/account/AccountShellClient";
import AccountSidebar, {
  AccountMobileNav,
} from "@components/ui/account/AccountSidebar";

const LABELS: AccountSidebarLabels = {
  nav: "Seccions del compte",
  catalog: "Els meus actes",
  catalogShort: "Actes",
  favorites: "Preferits",
  stats: "Estadístiques",
  profile: "El meu perfil",
  profileShort: "Perfil",
};

describe("AccountSidebar", () => {
  beforeEach(() => {
    auth = { isAuthenticated: false, isLoading: false, user: null };
  });

  it("renders nothing for anonymous visitors, failed enrichment, or incomplete onboarding", () => {
    const { unmount } = render(
      <AccountSidebar active="catalog" showStats labels={LABELS} />,
    );
    expect(screen.queryByTestId("account-sidebar")).not.toBeInTheDocument();
    unmount();

    auth = {
      isAuthenticated: true,
      isLoading: false,
      user: { id: "A", username: "sala-apolo", profileEnrichmentFailed: "auth" },
    };
    const { unmount: unmountFailed } = render(
      <AccountSidebar active="catalog" showStats labels={LABELS} />,
    );
    expect(screen.queryByTestId("account-sidebar")).not.toBeInTheDocument();
    unmountFailed();

    auth = {
      isAuthenticated: true,
      isLoading: false,
      user: { id: "A", username: "nova-sala", profileCompleted: false },
    };
    render(<AccountSidebar active="profile" showStats labels={LABELS} />);
    expect(screen.queryByTestId("account-sidebar")).not.toBeInTheDocument();
  });

  it("renders CSS-gated skeleton while auth is loading", () => {
    auth = { isAuthenticated: false, isLoading: true, user: null };
    const { container } = render(
      <AccountSidebar active="catalog" showStats labels={LABELS} />,
    );
    expect(container.querySelector(".account-sidebar-skeleton")).toBeInTheDocument();
  });

  it("shows identity link to /perfil/edita and marks active section cleanly", () => {
    auth = {
      isAuthenticated: true,
      isLoading: false,
      user: { id: "A", name: "Sala Apolo", username: "sala-apolo", profileCompleted: true },
    };
    render(<AccountSidebar active="catalog" showStats labels={LABELS} />);
    const sidebar = screen.getByTestId("account-sidebar");

    const identity = within(sidebar).getByRole("link", { name: /Sala Apolo/ });
    expect(identity).toHaveAttribute("href", "/perfil/edita");
    expect(identity).not.toHaveAttribute("aria-current");
    expect(within(sidebar).getByText("@sala-apolo")).toBeInTheDocument();

    const catalog = within(sidebar).getByRole("link", { name: "Els meus actes" });
    expect(catalog).toHaveAttribute("href", "/perfil/me/actes");
    expect(catalog).toHaveAttribute("aria-current", "page");

    expect(within(sidebar).getByRole("link", { name: "Preferits" })).toHaveAttribute(
      "href",
      "/preferits",
    );
    expect(within(sidebar).getByRole("link", { name: "Estadístiques" })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques",
    );
    expect(within(sidebar).getAllByRole("link")).toHaveLength(4);
  });

  it("hides Estadístiques when preview flag is off and marks identity active on profile", () => {
    auth = {
      isAuthenticated: true,
      isLoading: false,
      user: { id: "A", name: "Sala Apolo", username: "sala-apolo", profileCompleted: true },
    };
    render(<AccountSidebar active="profile" showStats={false} labels={LABELS} />);
    const sidebar = screen.getByTestId("account-sidebar");

    expect(within(sidebar).getByRole("link", { name: /Sala Apolo/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      within(sidebar).queryByRole("link", { name: "Estadístiques" }),
    ).not.toBeInTheDocument();
    expect(within(sidebar).getAllByRole("link")).toHaveLength(3);
  });
});

describe("AccountMobileNav", () => {
  it("exposes short 1-tap links including Perfil and respects showStats", () => {
    const { rerender } = render(
      <AccountMobileNav active="favorites" showStats labels={LABELS} />,
    );
    const nav = screen.getByTestId("account-mobile-nav");
    expect(within(nav).getAllByRole("link")).toHaveLength(4);
    expect(within(nav).getByRole("link", { name: "Preferits" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Perfil" })).toHaveAttribute(
      "href",
      "/perfil/edita",
    );

    rerender(<AccountMobileNav active="profile" showStats={false} labels={LABELS} />);
    expect(within(nav).getAllByRole("link")).toHaveLength(3);
    expect(within(nav).getByRole("link", { name: "Perfil" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

describe("AccountShellClient", () => {
  it("reserves mobile nav space with a CSS-gated skeleton while auth is loading", () => {
    auth = { isAuthenticated: false, isLoading: true, user: null };
    const { container } = render(
      <AccountShellClient active="catalog" showStats labels={LABELS}>
        <p>Catalog</p>
      </AccountShellClient>,
    );
    expect(container.querySelector(".account-sidebar-skeleton")).toBeInTheDocument();
    expect(container.querySelector(".account-mobile-nav-skeleton")).toBeInTheDocument();
    expect(screen.queryByTestId("account-mobile-nav")).not.toBeInTheDocument();
  });

  it("keeps adaptive mode plain white without sidebar for guests, and adds workspace when signed in", () => {
    auth = { isAuthenticated: false, isLoading: false, user: null };
    const { container, rerender } = render(
      <AccountShellClient active="favorites" mode="adaptive" showStats={false} labels={LABELS}>
        <p>Saved items</p>
      </AccountShellClient>,
    );
    const root = container.firstElementChild!;
    expect(root).not.toHaveAttribute("data-account-workspace");
    expect(root.className).not.toContain("bg-muted");
    expect(screen.queryByTestId("account-sidebar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("account-mobile-nav")).not.toBeInTheDocument();
    expect(screen.getByText("Saved items")).toBeInTheDocument();

    auth = {
      isAuthenticated: true,
      isLoading: false,
      user: { id: "A", name: "Alba", username: "alba", profileCompleted: true },
    };
    rerender(
      <AccountShellClient active="favorites" mode="adaptive" showStats={false} labels={LABELS}>
        <p>Saved items</p>
      </AccountShellClient>,
    );
    expect(container.firstElementChild).toHaveAttribute("data-account-workspace", "true");
    expect(container.firstElementChild!.className).toContain("bg-muted");
    expect(screen.getByTestId("account-sidebar")).toBeInTheDocument();
    expect(screen.getByTestId("account-mobile-nav")).toBeInTheDocument();
  });
});

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LocalizedPressableAnchor } from "@components/ui/primitives/PressableAnchor";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string | { pathname?: string };
    children: React.ReactNode;
  }) => (
    <a href={typeof href === "string" ? href : href.pathname ?? ""} {...rest}>
      {children}
    </a>
  ),
}));

describe("LocalizedPressableAnchor", () => {
  it("prefixes slugs starting with locale letters such as /esparreguera on /es", () => {
    render(
      <>
        <LocalizedPressableAnchor locale="es" href="/esparreguera">
          Esparreguera
        </LocalizedPressableAnchor>
        <LocalizedPressableAnchor locale="es" href="/es/barcelona">
          Barcelona
        </LocalizedPressableAnchor>
        <LocalizedPressableAnchor locale="ca" href="/esparreguera">
          Esparreguera CA
        </LocalizedPressableAnchor>
        <LocalizedPressableAnchor locale="es" href="/">
          Inicio
        </LocalizedPressableAnchor>
      </>,
    );

    expect(screen.getByRole("link", { name: "Esparreguera" })).toHaveAttribute(
      "href",
      "/es/esparreguera",
    );
    expect(screen.getByRole("link", { name: "Barcelona" })).toHaveAttribute(
      "href",
      "/es/barcelona",
    );
    expect(
      screen.getByRole("link", { name: "Esparreguera CA" }),
    ).toHaveAttribute("href", "/esparreguera");
    expect(screen.getByRole("link", { name: "Inicio" })).toHaveAttribute(
      "href",
      "/es",
    );
  });
});

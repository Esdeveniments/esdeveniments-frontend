import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import Pagination from "@components/ui/common/Pagination";

const destinations = {
  previous: { href: "/noticies?page=1", label: "Anterior" },
  next: { href: "/noticies?page=3", label: "Següent" },
};

describe("shared pagination links", () => {
  it("marks each link as previous or next for crawlers", () => {
    render(<Pagination label="Pàgines" position="Pàgina 2 de 3" {...destinations} />);
    expect(screen.getByRole("link", { name: "Anterior" })).toHaveAttribute("rel", "prev");
    expect(screen.getByRole("link", { name: "Següent" })).toHaveAttribute("rel", "next");
  });

  it("keeps the vignette ad off every link", () => {
    render(<Pagination label="Pàgines" {...destinations} />);
    for (const link of screen.getAllByRole("link")) {
      expect(link).toHaveAttribute("data-google-vignette", "false");
    }
  });

  it("signals navigation progress only when asked", () => {
    const { rerender } = render(<Pagination label="Pàgines" {...destinations} />);
    expect(screen.getByRole("link", { name: "Següent" })).not.toHaveAttribute(
      "data-pressable-link",
    );
    rerender(<Pagination label="Pàgines" showNavigationProgress {...destinations} />);
    expect(screen.getByRole("link", { name: "Següent" })).toHaveAttribute(
      "data-pressable-link",
      "plain",
    );
  });

  it("leaves no link where there is no page", () => {
    render(<Pagination label="Pàgines" next={destinations.next} />);
    expect(screen.queryByRole("link", { name: "Anterior" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});

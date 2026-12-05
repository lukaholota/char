// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SourceNameField } from "@/components/homebrew/HomebrewFormFields";

describe("поле «Джерело» хоумбрю", () => {
  it("підказує джерела, які вже є, і лишає вписати своє", () => {
    const { container } = render(<SourceNameField value="" onChange={vi.fn()} sourceNames={["Підземелля Драккенхейму", "Шедовдейл"]} />);
    const input = screen.getByLabelText("Джерело");
    const list = container.querySelector(`datalist#${input.getAttribute("list")}`);
    expect([...list!.querySelectorAll("option")].map((option) => option.getAttribute("value"))).toEqual(["Підземелля Драккенхейму", "Шедовдейл"]);
    expect(input.tagName).toBe("INPUT");
  });
});

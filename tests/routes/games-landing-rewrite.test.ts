import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { config, middleware } from "@/middleware";

function findRewrittenPathname(pathname: string, cookie = ""): string | null {
  const response = middleware(new NextRequest(`https://char.holota.family${pathname}`, { headers: { cookie } }));
  const rewrite = response.headers.get("x-middleware-rewrite");
  return rewrite ? new URL(rewrite).pathname : null;
}

describe("Holota VTT: гість бачить статичний лендинг, залогінений — свої кампанії за тією ж адресою", () => {
  it("middleware ловить обидві редакції", () => {
    expect(config.matcher).toEqual(expect.arrayContaining(["/games", "/2024/games"]));
  });

  it.each(["/games", "/2024/games"])("%s без сесії лишається статичним", (pathname) => {
    expect(findRewrittenPathname(pathname)).toBeNull();
    expect(findRewrittenPathname(pathname, "authjs.csrf-token=abc; authjs.callback-url=x")).toBeNull();
  });

  it.each(["authjs.session-token", "__Secure-authjs.session-token", "__Secure-authjs.session-token.0"])("кука %s веде на список кампаній", (name) => {
    expect(findRewrittenPathname("/games", `${name}=jwt`)).toBe("/games/mine");
    expect(findRewrittenPathname("/2024/games", `${name}=jwt`)).toBe("/2024/games/mine");
  });

  it("працює і в режимі без ШІ, а кімнати не чіпає", () => {
    expect(findRewrittenPathname("/no-ai/games")).toBe("/games");
    expect(findRewrittenPathname("/no-ai/games", "authjs.session-token=jwt")).toBe("/games/mine");
    expect(findRewrittenPathname("/games/abc", "authjs.session-token=jwt")).toBeNull();
  });
});

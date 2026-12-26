import { describe, expect, it } from "vitest";
import { unrollLoops } from "@/components/games/world3d/unroll-loops";

const squeeze = (text: string) => unrollLoops(text).replace(/\s+/g, " ");

describe("цикли шейдера рядок за рядком", () => {
  it.each([
    ["блок", "for(int i=0;i<2;i++){ if(a[i]>0){ b+=a[i]; } } c=i2;", "{ { if(a[0]>0){ b+=a[0]; } } } { { if(a[1]>0){ b+=a[1]; } } } c=i2;"],
    ["одна дія", "for(int i=0;i<2;i++) a[i]*=2.; b=1.;", "{ a[0]*=2.; } { a[1]*=2.; } b=1.;"],
    ["умова з блоком", "for(int i=0;i<2;i++) if(is(a[i])){ b=a[i]; } c=1.;", "{ if(is(a[0])){ b=a[0]; } } { if(is(a[1])){ b=a[1]; } } c=1.;"],
    ["цикл у циклі", "for(int i=0;i<2;i++) for(int j=i+1;j<3;j++) a[i]+=a[j];", "{ { a[0]+=a[1]; } { a[0]+=a[2]; } } { { a[1]+=a[2]; } }"],
    ["без циклів", "a=1.;", "a=1.;"],
  ])("%s", (_, text, unrolled) => {
    expect(squeeze(text)).toBe(unrolled);
  });

  it("незакрита дужка — помилка, а не мовчазний обрив шейдера", () => {
    expect(() => unrollLoops("for(int i=0;i<2;i++){ a=1.;")).toThrow("немає пари");
  });
});

import { describe, expect, it } from "vitest";
import { fpsP5 } from "./desempenho";

describe("fpsP5", () => {
  it("usa o quadro lento do 5º percentil, não a média", () => {
    const deltas = [...Array(95).fill(1 / 60), ...Array(5).fill(1 / 20)];
    expect(fpsP5(deltas)).toBe(20);
  });
  it("sem quadros é zero", () => expect(fpsP5([])).toBe(0));
});

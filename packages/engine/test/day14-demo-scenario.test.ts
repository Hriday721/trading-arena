import { describe, expect, it } from "vitest";
import { validateScenario } from "../src/scenario";
import { ScenarioDriver } from "../src/scenario-driver";
import demo from "../scenarios/week-2-demo-session.json";

const loadScenario = () => {
  const result = validateScenario(demo);
  if (!result.ok)
    throw new Error(
      `The demo scenario is not valid: ${result.errors.join("; ")}`,
    );
  return result.scenario;
};

describe("Week 2 demo scenario file", () => {
  it("is a valid scenario", () => {
    expect(validateScenario(demo).ok).toBe(true);
  });

  it("covers a full NSE session: 375 one-minute ticks", () => {
    const scenario = loadScenario();

    expect(scenario.ticks).toBe(375);
    expect(scenario.tickSeconds).toBe(60);
  });

  it("turns volatility clustering on", () => {
    expect(loadScenario().volatilityClustering).toEqual({
      reaction: 0.12,
      persistence: 0.85,
    });
  });

  it("has a downward shock at tick 200 and an upward one at tick 290", () => {
    const events = loadScenario().events;

    expect(events.map((event) => event.tick)).toEqual([200, 290]);
    expect(events[0].shock < 0).toBe(true);
    expect(events[1].shock > 0).toBe(true);
  });

  it("moves from a range, to a volatile slide, to a recovery trend", () => {
    const driver = new ScenarioDriver(loadScenario());

    expect(driver.regimeAt(199)).toBe("range");
    expect(driver.regimeAt(200)).toBe("volatile");
    expect(driver.regimeAt(289)).toBe("volatile");
    expect(driver.regimeAt(290)).toBe("trend");
  });

  it("makes a fair-value path with a positive price on every tick", () => {
    const path = new ScenarioDriver(loadScenario()).fairValues();

    expect(path).toHaveLength(376);
    expect(path.every((price) => Number.isFinite(price) && price > 0)).toBe(
      true,
    );
  });
});

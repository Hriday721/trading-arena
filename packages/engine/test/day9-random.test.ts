import { describe, expect, it } from "vitest";
import { OrderBook } from "../src/order-book";
import { SeededRandom } from "../src/random";
import { randomWalk } from "../src/random-walk";

const draw = (random: SeededRandom, count: number): number[] =>
  Array.from({ length: count }, () => random.next());
const mean = (values: number[]): number =>
  values.reduce((sum, v) => sum + v, 0) / values.length;
const standardDeviation = (values: number[]): number => {
  const average = mean(values);
  return Math.sqrt(
    values.reduce((sum, v) => sum + (v - average) ** 2, 0) / values.length,
  );
};

describe("SeededRandom: same seed, same numbers", () => {
  it("gives the identical sequence every run for the same seed", () => {
    expect(draw(new SeededRandom(42), 1000)).toEqual(
      draw(new SeededRandom(42), 1000),
    );
  });

  it("gives different sequences for different seeds", () => {
    expect(draw(new SeededRandom(42), 20)).not.toEqual(
      draw(new SeededRandom(43), 20),
    );
  });

  it("is pinned to known values, so the algorithm can never change by accident", () => {
    expect(draw(new SeededRandom(42), 3)).toEqual([
      0.6011037519201636, 0.44829055899754167, 0.8524657934904099,
    ]);
  });

  it("accepts text seeds, such as a date for the Daily Challenge", () => {
    const today = new SeededRandom("2026-11-29");

    expect(today.seed).toBe(4246269362);
    expect(today.next()).toBe(0.6871119812130928);
    expect(draw(new SeededRandom("2026-11-29"), 50)).toEqual(
      draw(new SeededRandom("2026-11-29"), 50),
    );
    expect(draw(new SeededRandom("2026-11-30"), 5)).not.toEqual(
      draw(new SeededRandom("2026-11-29"), 5),
    );
  });

  it("rejects a seed that is not a finite number", () => {
    expect(() => new SeededRandom(Number.NaN)).toThrow();
    expect(() => new SeededRandom(Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe("SeededRandom: the numbers behave like random numbers", () => {
  it("stays in the range 0 up to (not including) 1", () => {
    const values = draw(new SeededRandom(7), 20000);

    expect(Math.min(...values) >= 0).toBe(true);
    expect(Math.max(...values) < 1).toBe(true);
  });

  it("spreads evenly: mean near 0.5 and ten equal-width buckets about equally full", () => {
    const values = draw(new SeededRandom(2026), 100000);
    const buckets = new Array<number>(10).fill(0);
    for (const value of values) buckets[Math.floor(value * 10)] += 1;

    expect(Math.abs(mean(values) - 0.5) < 0.01).toBe(true);
    for (const count of buckets)
      expect(Math.abs(count - 10000) < 500).toBe(true);
  });

  it("int() stays inside its range, includes both ends and is roughly even", () => {
    const random = new SeededRandom(11);
    const counts = new Array<number>(7).fill(0);
    for (let i = 0; i < 12000; i++) counts[random.int(1, 6)] += 1;

    expect(counts[0]).toBe(0);
    for (let face = 1; face <= 6; face++)
      expect(Math.abs(counts[face] - 2000) < 200).toBe(true);
  });

  it("int() rejects bad ranges", () => {
    const random = new SeededRandom(1);

    expect(() => random.int(5, 1)).toThrow();
    expect(() => random.int(1.5, 3)).toThrow();
  });

  it("chance() never fires at 0, always fires at 1, and matches the odds in between", () => {
    const random = new SeededRandom(5);
    let never = 0;
    let always = 0;
    let sometimes = 0;
    for (let i = 0; i < 20000; i++) {
      if (random.chance(0)) never += 1;
      if (random.chance(1)) always += 1;
      if (random.chance(0.3)) sometimes += 1;
    }

    expect(never).toBe(0);
    expect(always).toBe(20000);
    expect(Math.abs(sometimes / 20000 - 0.3) < 0.02).toBe(true);
    expect(() => random.chance(1.5)).toThrow();
  });

  it("pick() returns items from the list and refuses an empty list", () => {
    const random = new SeededRandom(3);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++)
      seen.add(random.pick(["retail", "institution", "whale"]));

    expect([...seen].sort()).toEqual(["institution", "retail", "whale"]);
    expect(() => random.pick([])).toThrow();
  });

  it("normal() follows a bell curve with the mean and spread you ask for", () => {
    const standard = Array.from(
      { length: 50000 },
      (
        (random) => () =>
          random.normal()
      )(new SeededRandom(9)),
    );
    const scaled = Array.from(
      { length: 50000 },
      (
        (random) => () =>
          random.normal(100, 15)
      )(new SeededRandom(9)),
    );

    expect(Math.abs(mean(standard)) < 0.02).toBe(true);
    expect(Math.abs(standardDeviation(standard) - 1) < 0.02).toBe(true);
    expect(Math.abs(mean(scaled) - 100) < 0.3).toBe(true);
    expect(Math.abs(standardDeviation(scaled) - 15) < 0.3).toBe(true);
  });
});

describe("SeededRandom: forked streams", () => {
  it("gives each label its own repeatable stream", () => {
    const a1 = new SeededRandom(42).fork("bot-a");
    const a2 = new SeededRandom(42).fork("bot-a");
    const b = new SeededRandom(42).fork("bot-b");

    expect(a1.seed).toBe(901587895);
    expect(a1.next()).toBe(0.15570236998610198);
    expect(draw(a1, 10)).toEqual(draw(a2, 11).slice(1));
    expect(draw(new SeededRandom(42).fork("bot-a"), 10)).not.toEqual(
      draw(b, 10),
    );
  });

  it("does not depend on how many numbers the parent has already used", () => {
    const fresh = new SeededRandom(42);
    const used = new SeededRandom(42);
    draw(used, 500);

    expect(draw(used.fork("bot-a"), 10)).toEqual(draw(fresh.fork("bot-a"), 10));
  });

  it("never disturbs the parent, and adding a new stream never changes the others", () => {
    const withoutExtra = new SeededRandom(42);
    const botA = withoutExtra.fork("bot-a");
    const expectedA = draw(botA, 20);

    const withExtra = new SeededRandom(42);
    const extra = withExtra.fork("new-bot");
    draw(extra, 100);
    const sameBotA = withExtra.fork("bot-a");

    expect(draw(sameBotA, 20)).toEqual(expectedA);
    expect(draw(withExtra, 5)).toEqual(draw(new SeededRandom(42), 5));
  });
});

describe("randomWalk()", () => {
  it("starts at the start price and never goes below zero", () => {
    const prices = randomWalk(new SeededRandom(1), 10000, 2000, 0.02);

    expect(prices).toHaveLength(2001);
    expect(prices[0]).toBe(10000);
    expect(Math.min(...prices) > 0).toBe(true);
  });

  it("gives the same path for the same seed and a different path for another", () => {
    const first = randomWalk(new SeededRandom("scenario-1"), 10000, 100, 0.01);

    expect(
      randomWalk(new SeededRandom("scenario-1"), 10000, 100, 0.01),
    ).toEqual(first);
    expect(
      randomWalk(new SeededRandom("scenario-2"), 10000, 100, 0.01),
    ).not.toEqual(first);
  });

  it("has step-to-step returns whose size matches the volatility you asked for", () => {
    const prices = randomWalk(new SeededRandom(2026), 10000, 5000, 0.01);
    const returns = prices
      .slice(1)
      .map((price, i) => Math.log(price / prices[i]));

    expect(Math.abs(standardDeviation(returns) - 0.01) < 0.0005).toBe(true);
    expect(Math.abs(mean(returns)) < 0.0006).toBe(true);
  });

  it("makes the price drift upward when you give it positive drift", () => {
    const up = randomWalk(new SeededRandom(8), 10000, 2000, 0.005, 0.001);

    expect(up[2000] > up[0]).toBe(true);
  });

  it("stays flat with zero volatility and zero drift, and rejects bad inputs", () => {
    expect(randomWalk(new SeededRandom(1), 10000, 5, 0)).toEqual([
      10000, 10000, 10000, 10000, 10000, 10000,
    ]);
    expect(() => randomWalk(new SeededRandom(1), 0, 5, 0.01)).toThrow();
    expect(() => randomWalk(new SeededRandom(1), 100, 2.5, 0.01)).toThrow();
    expect(() => randomWalk(new SeededRandom(1), 100, 5, -0.01)).toThrow();
  });
});

describe("Same seed, same match", () => {
  const simulate = (seed: string) => {
    const flow = new SeededRandom(seed).fork("order-flow");
    const book = new OrderBook();
    for (let i = 0; i < 400; i++) {
      const side = flow.chance(0.5) ? "buy" : "sell";
      const base = {
        id: `o${i}`,
        traderId: `t${flow.int(1, 5)}`,
        side,
        timestamp: i,
      } as const;
      if (flow.chance(0.7)) {
        book.place({
          ...base,
          type: "limit",
          price: 9900 + flow.int(0, 200),
          quantity: flow.int(1, 20),
        });
      } else {
        book.place({ ...base, type: "market", quantity: flow.int(1, 10) });
      }
    }
    return {
      tape: book.tape(),
      depth: book.depth(),
      events: book.recording().events,
    };
  };

  it("builds the identical book, tape and event log from the same seed", () => {
    const first = simulate("day-1");
    const second = simulate("day-1");

    expect(first.tape.length).toBeGreaterThan(20);
    expect(second).toEqual(first);
  });

  it("builds a different match from a different seed", () => {
    expect(
      JSON.stringify(simulate("day-1").tape) ===
        JSON.stringify(simulate("day-2").tape),
    ).toBe(false);
  });
});

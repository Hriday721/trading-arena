import { describe, expect, it } from "vitest";
import type { Candle } from "../src/candles";
import { renderSessionSvg } from "../src/session-chart";
import type { SessionChartInput } from "../src/session-chart";

const candle = (
  index: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 10,
): Candle => ({
  index,
  startTick: index * 5,
  endTick: index * 5 + 4,
  open,
  high,
  low,
  close,
  volume,
  trades: volume > 0 ? 3 : 0,
  vwap: volume > 0 ? (open + close) / 2 : undefined,
});

const sampleInput = (
  overrides: Partial<SessionChartInput> = {},
): SessionChartInput => ({
  title: "A simulated session",
  subtitle: "NIFTA, 5-tick candles",
  candles: [
    candle(0, 100, 104, 98, 103),
    candle(1, 103, 105, 99, 100),
    candle(2, 100, 101, 96, 97, 0),
    candle(3, 97, 102, 97, 101),
  ],
  periodTicks: 5,
  fairValues: Array.from(
    { length: 20 },
    (_, tick) => 100 + Math.sin(tick / 3) * 2,
  ),
  pendingStops: Array.from({ length: 20 }, (_, tick) => tick % 5),
  news: [{ tick: 10, headline: "Rates raised" }],
  formatPrice: (paise) => `₹${(paise / 100).toFixed(2)}`,
  timeLabel: (tick) => `t${tick}`,
  ...overrides,
});

const count = (text: string, piece: string): number =>
  text.split(piece).length - 1;

const syntheticSession = (): SessionChartInput => {
  let seed = 7;
  const random = () =>
    (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const candles: Candle[] = [];
  const fairValues: number[] = [];
  let price = 2252500;
  for (let i = 0; i < 75; i++) {
    const open = price;
    let high = open;
    let low = open;
    for (let t = 0; t < 5; t++) {
      price *= Math.exp((random() - 0.5) * 0.002);
      high = Math.max(high, price);
      low = Math.min(low, price);
      fairValues.push(price);
    }
    candles.push(
      candle(i, open, high, low, price, Math.round(20 + random() * 80)),
    );
  }
  fairValues.push(price);
  return sampleInput({
    candles,
    fairValues,
    pendingStops: fairValues.map((_, tick) =>
      Math.round(3 + 3 * Math.sin(tick / 20)),
    ),
    news: [
      {
        tick: 200,
        headline: "Central bank raises rates by more than expected",
      },
      { tick: 290, headline: "Government announces fiscal support package" },
    ],
    timeLabel: (tick) =>
      `${String(9 + Math.floor((15 + tick) / 60)).padStart(2, "0")}:${String((15 + tick) % 60).padStart(2, "0")}`,
  });
};

describe("renderSessionSvg()", () => {
  it("makes a complete SVG with the title in it", () => {
    const svg = renderSessionSvg(sampleInput());

    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg.includes('viewBox="0 0 1000 700"')).toBe(true);
    expect(svg.includes("<title>A simulated session</title>")).toBe(true);
    expect(svg.includes("NIFTA, 5-tick candles")).toBe(true);
  });

  it("draws one wick and one body per candle, coloured by direction", () => {
    const svg = renderSessionSvg(sampleInput());

    expect(count(svg, 'class="wick"')).toBe(4);
    expect(count(svg, 'class="body"')).toBe(4);
    expect(count(svg, 'class="candle up"')).toBe(2);
    expect(count(svg, 'class="candle down"')).toBe(2);
  });

  it("never prints a number that is not a number", () => {
    for (const input of [sampleInput(), syntheticSession()]) {
      const svg = renderSessionSvg(input);

      expect(svg.includes("NaN")).toBe(false);
      expect(svg.includes("Infinity")).toBe(false);
      expect(svg.includes("undefined")).toBe(false);
    }
  });

  it("escapes characters that would break the SVG", () => {
    const svg = renderSessionSvg(
      sampleInput({
        title: 'Rates <up> & "down"',
        news: [{ tick: 5, headline: "Tom & Jerry's <big> day" }],
      }),
    );

    expect(svg.includes("Rates &lt;up&gt; &amp; &quot;down&quot;")).toBe(true);
    expect(svg.includes("Tom &amp; Jerry&apos;s &lt;big&gt; day")).toBe(true);
    expect(svg.includes("<big>")).toBe(false);
  });

  it("shortens very long headlines with an ellipsis", () => {
    const svg = renderSessionSvg(
      sampleInput({ news: [{ tick: 5, headline: "x".repeat(80) }] }),
    );

    expect(svg.includes("x".repeat(43) + "…")).toBe(true);
    expect(svg.includes("x".repeat(60))).toBe(false);
  });

  it("draws the fair-value line with one point per tick", () => {
    const svg = renderSessionSvg(sampleInput());
    const match = /<polyline class="fair-value" points="([^"]+)"/.exec(svg);

    expect(match).not.toBeNull();
    expect((match as RegExpExecArray)[1].split(" ")).toHaveLength(20);
  });

  it("keeps a candle visible when its open and close are the same", () => {
    const svg = renderSessionSvg(
      sampleInput({
        candles: [candle(0, 100, 103, 97, 100), candle(1, 100, 101, 99, 100)],
      }),
    );
    const heights = [
      ...svg.matchAll(/<rect class="body"[^>]*height="([\d.]+)"/g),
    ].map((m) => Number(m[1]));

    expect(heights).toHaveLength(2);
    expect(heights.every((height) => height >= 1.5)).toBe(true);
  });

  it("marks each news item with a line and a label, in the right order", () => {
    const svg = renderSessionSvg(
      sampleInput({
        news: [
          { tick: 4, headline: "First" },
          { tick: 15, headline: "Second" },
        ],
      }),
    );
    const lines = [...svg.matchAll(/<line class="news" x1="([\d.]+)"/g)].map(
      (m) => Number(m[1]),
    );

    expect(lines).toHaveLength(2);
    expect(lines[0] < lines[1]).toBe(true);
    expect(svg.includes("t4  First")).toBe(true);
    expect(svg.includes("t15  Second")).toBe(true);
  });

  it("labels the open and the close on the time axis, at whole steps in between", () => {
    const svg = renderSessionSvg(sampleInput());
    const labels = [
      ...svg.matchAll(/text-anchor="middle">(t\d+)<\/text>/g),
    ].map((m) => m[1]);

    expect(labels[0]).toBe("t0");
    expect(labels[labels.length - 1]).toBe("t19");
    expect(labels).toEqual(["t0", "t5", "t10", "t15", "t19"]);
  });

  it("puts the labels of news items on different lines so they cannot overlap", () => {
    const svg = renderSessionSvg(
      sampleInput({
        news: [
          { tick: 4, headline: "First" },
          { tick: 6, headline: "Second" },
        ],
      }),
    );
    const ys = [...svg.matchAll(/y="([\d.]+)" fill="#ffb454"/g)].map((m) =>
      Number(m[1]),
    );

    expect(ys).toHaveLength(2);
    expect(ys[0] !== ys[1]).toBe(true);
  });

  it("only shows the stop-loss panel when it is given stop counts", () => {
    expect(
      renderSessionSvg(sampleInput()).includes(
        "Resting stop-losses (most at once: 4)",
      ),
    ).toBe(true);
    expect(
      renderSessionSvg(sampleInput({ pendingStops: undefined })).includes(
        "Resting stop-losses",
      ),
    ).toBe(false);
  });

  it("copes with quiet candles that have no volume at all", () => {
    const svg = renderSessionSvg(
      sampleInput({
        candles: [
          candle(0, 100, 100, 100, 100, 0),
          candle(1, 100, 100, 100, 100, 0),
        ],
      }),
    );

    expect(count(svg, 'class="volume"')).toBe(0);
    expect(svg.includes("NaN")).toBe(false);
  });

  it("copes with a market where the price never moves", () => {
    const flat = Array.from({ length: 20 }, () => 100);
    const svg = renderSessionSvg(
      sampleInput({
        candles: [candle(0, 100, 100, 100, 100), candle(1, 100, 100, 100, 100)],
        fairValues: flat,
      }),
    );

    expect(svg.includes("NaN")).toBe(false);
    expect(svg.includes("Infinity")).toBe(false);
  });

  it("gives the same picture for the same input every time", () => {
    expect(renderSessionSvg(syntheticSession())).toBe(
      renderSessionSvg(syntheticSession()),
    );
  });

  it("refuses to draw nothing, or a nonsense period", () => {
    expect(() => renderSessionSvg(sampleInput({ candles: [] }))).toThrow();
    expect(() => renderSessionSvg(sampleInput({ periodTicks: 0 }))).toThrow();
  });
});

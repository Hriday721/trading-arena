import type { Candle } from "./candles";

export interface ChartNews {
  tick: number;
  headline: string;
}

export interface SessionChartInput {
  title: string;
  subtitle?: string;
  candles: readonly Candle[];
  periodTicks: number;
  fairValues: readonly number[];
  pendingStops?: readonly number[];
  news?: readonly ChartNews[];
  formatPrice: (paise: number) => string;
  timeLabel: (tick: number) => string;
}

const WIDTH = 1000;
const HEIGHT = 700;
const LEFT = 84;
const RIGHT = 24;
const PRICE_TOP = 92;
const PRICE_BOTTOM = 420;
const VOLUME_TOP = 438;
const VOLUME_BOTTOM = 520;
const STOPS_TOP = 548;
const STOPS_BOTTOM = 620;
const AXIS_Y = 646;

const COLORS = {
  background: "#0f1220",
  panel: "#161a2e",
  grid: "#2a3050",
  text: "#c9cfe6",
  muted: "#8a92b2",
  up: "#2ec4a0",
  down: "#ff6b6b",
  fair: "#9b8cff",
  news: "#ffb454",
  stops: "#ff8a5c",
};

const FONT = "Inter, 'Segoe UI', Arial, sans-serif";

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function n(value: number): string {
  return String(Number(value.toFixed(2)));
}

function shorten(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}

function axisTicks(lastTick: number): number[] {
  const steps = [1, 2, 5, 10, 15, 20, 25, 30, 60, 120, 240];
  const step = steps.find((candidate) => lastTick / candidate <= 8) ?? 240;
  const ticks: number[] = [];
  for (let tick = 0; tick <= lastTick; tick += step) ticks.push(tick);
  const last = ticks[ticks.length - 1];
  if (last !== lastTick) {
    if (lastTick - last < step * 0.4) ticks.pop();
    ticks.push(lastTick);
  }
  return ticks;
}

export function renderSessionSvg(input: SessionChartInput): string {
  const { candles, fairValues, periodTicks } = input;
  if (candles.length === 0)
    throw new Error("renderSessionSvg() needs at least one candle");
  if (!Number.isInteger(periodTicks) || periodTicks < 1) {
    throw new Error("periodTicks must be a whole number of at least 1");
  }

  const plotWidth = WIDTH - LEFT - RIGHT;
  const lastTick = Math.max(
    fairValues.length > 0
      ? fairValues.length - 1
      : candles[candles.length - 1].endTick,
    1,
  );
  const centreTick = (candle: Candle): number =>
    Math.min(candle.startTick + periodTicks / 2, lastTick);
  const x = (tick: number): number => LEFT + (tick / lastTick) * plotWidth;

  let low = Math.min(...candles.map((c) => c.low), ...fairValues);
  let high = Math.max(...candles.map((c) => c.high), ...fairValues);
  const padding = (high - low || 1) * 0.06;
  low -= padding;
  high += padding;
  const priceHeight = PRICE_BOTTOM - PRICE_TOP;
  const y = (price: number): number =>
    PRICE_TOP + ((high - price) / (high - low)) * priceHeight;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" font-family="${FONT}">`,
    `<title>${escapeXml(input.title)}</title>`,
    `<desc>${escapeXml(`Candlestick chart of a simulated session with ${candles.length} candles, the fair value line, volume and resting stop-losses.`)}</desc>`,
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="${COLORS.background}"/>`,
    `<text x="${LEFT}" y="38" fill="${COLORS.text}" font-size="22" font-weight="600">${escapeXml(input.title)}</text>`,
  );
  if (input.subtitle) {
    parts.push(
      `<text x="${LEFT}" y="60" fill="${COLORS.muted}" font-size="13">${escapeXml(input.subtitle)}</text>`,
    );
  }
  parts.push(
    `<g font-size="12" fill="${COLORS.muted}">`,
    `<rect x="${WIDTH - 372}" y="26" width="12" height="12" fill="${COLORS.up}"/>`,
    `<rect x="${WIDTH - 356}" y="26" width="12" height="12" fill="${COLORS.down}"/>`,
    `<text x="${WIDTH - 338}" y="37">traded price candles</text>`,
    `<line x1="${WIDTH - 210}" y1="32" x2="${WIDTH - 186}" y2="32" stroke="${COLORS.fair}" stroke-width="2"/>`,
    `<text x="${WIDTH - 178}" y="37">fair value</text>`,
    `</g>`,
  );

  for (const [top, bottom] of [
    [PRICE_TOP, PRICE_BOTTOM],
    [VOLUME_TOP, VOLUME_BOTTOM],
    [STOPS_TOP, STOPS_BOTTOM],
  ]) {
    parts.push(
      `<rect x="${LEFT}" y="${top}" width="${plotWidth}" height="${bottom - top}" fill="${COLORS.panel}"/>`,
    );
  }

  for (let i = 0; i <= 4; i++) {
    const price = low + ((high - low) * i) / 4;
    parts.push(
      `<line x1="${LEFT}" y1="${n(y(price))}" x2="${WIDTH - RIGHT}" y2="${n(y(price))}" stroke="${COLORS.grid}" stroke-width="1"/>`,
      `<text x="${LEFT - 8}" y="${n(y(price) + 4)}" fill="${COLORS.muted}" font-size="11" text-anchor="end">${escapeXml(input.formatPrice(price))}</text>`,
    );
  }

  for (const tick of axisTicks(lastTick)) {
    parts.push(
      `<line x1="${n(x(tick))}" y1="${PRICE_TOP}" x2="${n(x(tick))}" y2="${STOPS_BOTTOM}" stroke="${COLORS.grid}" stroke-width="1" stroke-dasharray="2 4"/>`,
      `<text x="${n(x(tick))}" y="${AXIS_Y}" fill="${COLORS.muted}" font-size="11" text-anchor="middle">${escapeXml(input.timeLabel(tick))}</text>`,
    );
  }

  const slot = (plotWidth / lastTick) * periodTicks;
  const bodyWidth = Math.max(2, slot * 0.66);
  for (const candle of candles) {
    const centre = x(centreTick(candle)); // CHANGED
    const direction = candle.close >= candle.open ? "up" : "down";
    const color = direction === "up" ? COLORS.up : COLORS.down;
    const bodyTop = y(Math.max(candle.open, candle.close));
    const bodyHeight = Math.max(
      1.5,
      y(Math.min(candle.open, candle.close)) - bodyTop,
    );
    parts.push(
      `<g class="candle ${direction}">`,
      `<line class="wick" x1="${n(centre)}" y1="${n(y(candle.high))}" x2="${n(centre)}" y2="${n(y(candle.low))}" stroke="${color}" stroke-width="1.2"/>`,
      `<rect class="body" x="${n(centre - bodyWidth / 2)}" y="${n(bodyTop)}" width="${n(bodyWidth)}" height="${n(bodyHeight)}" fill="${color}"/>`,
      `</g>`,
    );
  }

  const fairPoints = fairValues
    .map((price, tick) => `${n(x(tick))},${n(y(price))}`)
    .join(" ");
  parts.push(
    `<polyline class="fair-value" points="${fairPoints}" fill="none" stroke="${COLORS.fair}" stroke-width="1.6" stroke-linejoin="round"/>`,
  );

  const maxVolume = Math.max(...candles.map((c) => c.volume));
  const volumeHeight = VOLUME_BOTTOM - VOLUME_TOP - 8;
  parts.push(
    `<text x="${LEFT + 8}" y="${VOLUME_TOP + 16}" fill="${COLORS.muted}" font-size="11">Volume per candle (most: ${maxVolume})</text>`,
  );
  if (maxVolume > 0) {
    for (const candle of candles) {
      const barHeight = (candle.volume / maxVolume) * volumeHeight;
      const color = candle.close >= candle.open ? COLORS.up : COLORS.down;
      parts.push(
        `<rect class="volume" x="${n(x(centreTick(candle)) - bodyWidth / 2)}" y="${n(VOLUME_BOTTOM - barHeight)}" width="${n(bodyWidth)}" height="${n(barHeight)}" fill="${color}" opacity="0.75"/>`, // CHANGED
      );
    }
  }

  if (input.pendingStops) {
    const stops = input.pendingStops;
    const maxStops = Math.max(...stops, 1);
    const stopsHeight = STOPS_BOTTOM - STOPS_TOP - 8;
    const line = stops
      .map(
        (count, tick) =>
          `${n(x(tick))},${n(STOPS_BOTTOM - (count / maxStops) * stopsHeight)}`,
      )
      .join(" ");
    parts.push(
      `<text x="${LEFT + 8}" y="${STOPS_TOP + 16}" fill="${COLORS.muted}" font-size="11">Resting stop-losses (most at once: ${maxStops})</text>`,
      `<polyline class="stops" points="${line}" fill="none" stroke="${COLORS.stops}" stroke-width="1.4" stroke-linejoin="round"/>`,
    );
  }

  (input.news ?? []).forEach((item, index) => {
    const position = x(item.tick);
    const labelY = PRICE_TOP + 16 + (index % 3) * 16;
    const nearRightEdge = position > WIDTH - 300;
    parts.push(
      `<line class="news" x1="${n(position)}" y1="${PRICE_TOP}" x2="${n(position)}" y2="${STOPS_BOTTOM}" stroke="${COLORS.news}" stroke-width="1.2" stroke-dasharray="5 4"/>`,
      `<text x="${n(position + (nearRightEdge ? -6 : 6))}" y="${labelY}" fill="${COLORS.news}" font-size="12" text-anchor="${nearRightEdge ? "end" : "start"}">${escapeXml(`${input.timeLabel(item.tick)}  ${shorten(item.headline, 44)}`)}</text>`,
    );
  });

  parts.push(`</svg>`);
  return parts.join("\n");
}

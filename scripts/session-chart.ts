import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import demoScenario from "../packages/engine/scenarios/week-2-demo-session.json";
import {
  MarketMaker,
  MeanReverter,
  NSE_EQUITY_PROFILE,
  ScenarioDriver,
  SimulationClock,
  TrendFollower,
  buildCandles,
  closeToCloseReturns,
  createNoiseTraders,
  createRetailTraders,
  describeReturns,
  formatMoney,
  renderSessionSvg,
  runSimulation,
  validateScenario,
} from "../packages/engine/src/index";

const TICK_SIZE = 100;
const PERIOD_TICKS = 5;

const checked = validateScenario(demoScenario);
if (!checked.ok) {
  console.error(
    `The demo scenario is not valid:\n${checked.errors.join("\n")}`,
  );
  process.exit(1);
}
const scenario = checked.scenario;

const clock = new SimulationClock(NSE_EQUITY_PROFILE);
if (
  scenario.ticks !== clock.lastTick ||
  scenario.tickSeconds !== clock.secondsPerTick
) {
  console.error(
    "The demo scenario should cover one full NSE session of one-minute ticks.",
  );
  process.exit(1);
}

const driver = new ScenarioDriver(scenario);
const bots = [
  new MarketMaker("maker"),
  ...createNoiseTraders(10),
  ...createRetailTraders(8),
  new TrendFollower("trend-1"),
  new MeanReverter("revert-1"),
];

const result = runSimulation(driver, bots, { tickSize: TICK_SIZE });
const tape = result.book.tape();
const candles = buildCandles(tape, {
  periodTicks: PERIOD_TICKS,
  lastTick: driver.ticks,
});
const minutesPerCandle = (PERIOD_TICKS * scenario.tickSeconds) / 60;

const svg = renderSessionSvg({
  title: `Trading Arena: a simulated session in ${scenario.instrument.symbol}`,
  subtitle: `${scenario.title} · ${minutesPerCandle}-minute candles · ${tape.length} trades · seed "${scenario.seed}"`,
  candles,
  periodTicks: PERIOD_TICKS,
  fairValues: driver.fairValues(),
  pendingStops: result.snapshots.map((snapshot) => snapshot.pendingStops),
  news: scenario.events.map((event) => ({
    tick: event.tick,
    headline: event.headline,
  })),
  formatPrice: (paise) => formatMoney(NSE_EQUITY_PROFILE, paise),
  timeLabel: (tick) => clock.timeLabel(tick),
});

const outputPath = resolve("docs", "charts", "week-2-session.svg");
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, svg, "utf8");

const sharesTraded = tape.reduce((sum, trade) => sum + trade.quantity, 0);
const emptyTicks = result.snapshots.filter(
  (s) => s.bestBid === undefined || s.bestAsk === undefined,
).length;
const mostStops = Math.max(...result.snapshots.map((s) => s.pendingStops));
const lowest = Math.min(...candles.map((c) => c.low));
const highest = Math.max(...candles.map((c) => c.high));
const report = describeReturns(closeToCloseReturns(candles));

console.log(`Chart written to ${outputPath}`);
console.log(`Trades: ${tape.length}   Shares traded: ${sharesTraded}`);
console.log(
  `Traded range: ${formatMoney(NSE_EQUITY_PROFILE, lowest)} to ${formatMoney(NSE_EQUITY_PROFILE, highest)}`,
);
console.log(`Most stop-losses resting at once: ${mostStops}`);
console.log(
  `Ticks with an empty side of the book: ${emptyTicks}   Rejected bot orders: ${result.stats.rejected}`,
);
console.log(
  `${minutesPerCandle}-minute candle returns: spread ${(report.standardDeviation * 10000).toFixed(1)}bp, ` +
    `fat tails ${report.excessKurtosis.toFixed(2)}, size-echo ${report.absoluteReturnAutocorrelation[0].toFixed(2)}`,
);

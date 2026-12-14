import { useMemo } from "react";
import {
  NSE_EQUITY_PROFILE,
  SimulationClock,
  createStandardBots,
  formatMoney,
  validateScenario,
} from "@arena/engine";
import demoScenario from "@arena/engine/scenarios/week-2-demo-session.json";
import { ChartPanel } from "./components/ChartPanel";
import { Controls } from "./components/Controls";
import { NewsFeed } from "./components/NewsFeed";
import { PriceHeader } from "./components/PriceHeader";
import { StatGrid } from "./components/StatGrid";
import {
  collectNews,
  latestTwoPrices,
  priceDirection,
  progressPercent,
  sessionStatus,
} from "./lib/market-view";
import { SPEEDS, useLiveMarket } from "./useLiveMarket";

const TICK_SIZE = 100;

const checked = validateScenario(demoScenario);
if (!checked.ok) {
  throw new Error(
    `The demo scenario is not valid: ${checked.errors.join("; ")}`,
  );
}
const scenario = checked.scenario;

const money = (paise: number | undefined): string =>
  paise === undefined ? "—" : formatMoney(NSE_EQUITY_PROFILE, paise);

export function App() {
  const clock = useMemo(() => new SimulationClock(NSE_EQUITY_PROFILE), []);
  const market = useLiveMarket({
    scenario,
    createBots: createStandardBots,
    tickSize: TICK_SIZE,
  });
  const { snapshot, history } = market;

  const [previousPrice, currentPrice] = latestTwoPrices(history);
  const status = sessionStatus(snapshot, market.running);
  const news = collectNews(history);

  const timeText = snapshot ? clock.timeLabel(snapshot.tick) : "09:15";
  const tickText = snapshot
    ? `Tick ${snapshot.tick} of ${snapshot.lastTick}`
    : "Not started";

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1>Trading Arena</h1>
          <p className="muted">
            Day 16: a live candlestick chart built from the engine's trades
          </p>
        </div>
        <div className="seed muted">
          {market.title} · seed <code>{String(market.seed)}</code>
        </div>
      </header>

      <PriceHeader
        symbol={scenario.instrument.symbol}
        priceText={money(snapshot?.lastPrice)}
        direction={priceDirection(previousPrice, currentPrice)}
        timeText={timeText}
        tickText={tickText}
        status={status}
        progress={progressPercent(snapshot)}
      />

      <Controls
        status={status}
        speed={market.speed}
        speeds={SPEEDS}
        onPlay={market.play}
        onPause={market.pause}
        onStep={market.step}
        onReset={market.reset}
        onNewSession={market.newSession}
        onSpeedChange={market.setSpeed}
      />

      <ChartPanel
        getCandles={market.candles}
        tick={snapshot?.tick}
        seed={market.seed}
        lastTick={market.lastTick}
        tickSeconds={scenario.tickSeconds}
        history={history}
        lastPrice={snapshot?.lastPrice}
        news={news}
        formatPrice={money}
        timeLabel={(tick) => clock.timeLabel(tick)}
      />

      <StatGrid
        stats={[
          {
            label: "Best bid",
            value: money(snapshot?.bestBid),
            note: "highest price a buyer offers",
          },
          {
            label: "Best ask",
            value: money(snapshot?.bestAsk),
            note: "lowest price a seller wants",
          },
          {
            label: "Spread",
            value: money(snapshot?.spread),
            note: "the gap between them",
          },
          {
            label: "Mid price",
            value: money(snapshot?.midPrice),
            note: "halfway between bid and ask",
          },
          {
            label: "Trades",
            value: snapshot ? String(snapshot.totalTrades) : "0",
            note: snapshot
              ? `${snapshot.tradesThisTick} this tick`
              : "none yet",
          },
          {
            label: "Fair value",
            value: money(snapshot?.fairValue),
            note: "hidden from players in the real game",
          },
        ]}
      />

      <NewsFeed items={news} timeLabel={(tick) => clock.timeLabel(tick)} />

      <p className="footnote muted">
        Prices here are not scripted. Ten noise traders, a market maker, retail
        traders and two strategy bots trade against each other through the real
        order book from the engine package, and the last price is whatever
        traded last.
      </p>
    </main>
  );
}

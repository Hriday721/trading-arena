import { useMemo, useState } from "react";
import type { Candle, MarketSnapshot } from "@arena/engine";
import { CandleChart } from "../chart/CandleChart";
import { periodLabel } from "../chart/chart-math";
import type { NewsItem } from "../lib/market-view";

const PERIODS = [1, 5, 15] as const;

interface ChartPanelProps {
  getCandles: (periodTicks: number) => Candle[];
  tick: number | undefined;
  seed: string | number;
  lastTick: number;
  tickSeconds: number;
  history: readonly MarketSnapshot[];
  lastPrice: number | undefined;
  news: readonly NewsItem[];
  formatPrice: (paise: number) => string;
  timeLabel: (tick: number) => string;
}

export function ChartPanel(props: ChartPanelProps) {
  const [periodTicks, setPeriodTicks] = useState<number>(5);
  const [showFairValue, setShowFairValue] = useState(false);

  const candles = useMemo(
    () => props.getCandles(periodTicks),
    // The candles only change when the market moves, the candle length changes, or a new session starts.
    [props.tick, periodTicks, props.seed],
  );
  const fairValues = showFairValue
    ? props.history.map((snapshot) => snapshot.fairValue)
    : undefined;

  return (
    <section className="card chart-card" aria-label="Price chart">
      <div className="chart-head">
        <h2>Price</h2>
        <div className="chart-options">
          <label className="check">
            <input
              type="checkbox"
              checked={showFairValue}
              onChange={(event) => setShowFairValue(event.target.checked)}
            />
            <span>Fair value (developer view)</span>
          </label>
          <div
            className="period-picker"
            role="group"
            aria-label="Candle length"
          >
            {PERIODS.map((period) => (
              <button
                key={period}
                className={`button small ${periodTicks === period ? "active" : ""}`}
                onClick={() => setPeriodTicks(period)}
                aria-pressed={periodTicks === period}
              >
                {periodLabel(period, props.tickSeconds)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <CandleChart
        candles={candles}
        periodTicks={periodTicks}
        lastTick={props.lastTick}
        lastPrice={props.lastPrice}
        news={props.news}
        fairValues={fairValues}
        formatPrice={props.formatPrice}
        timeLabel={props.timeLabel}
      />
    </section>
  );
}

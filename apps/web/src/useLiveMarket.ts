import { useEffect, useState } from "react";
import { LiveMarket } from "@arena/engine";
import type { Candle, LiveMarketOptions, MarketSnapshot } from "@arena/engine";

export const SPEEDS = [1, 5, 20, 60] as const;

export interface LiveMarketControls {
  snapshot: MarketSnapshot | undefined;
  history: readonly MarketSnapshot[];
  running: boolean;
  speed: number;
  seed: string | number;
  title: string;
  lastTick: number;
  candles: (periodTicks: number) => Candle[];
  play: () => void;
  pause: () => void;
  step: () => void;
  reset: () => void;
  newSession: () => void;
  setSpeed: (ticksPerSecond: number) => void;
}

export function useLiveMarket(options: LiveMarketOptions): LiveMarketControls {
  const [market] = useState(() => new LiveMarket(options));
  const [snapshot, setSnapshot] = useState<MarketSnapshot | undefined>(
    undefined,
  );
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<number>(5);
  const [seed, setSeed] = useState<string | number>(market.seed);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      const next = market.step();
      if (!next) {
        setRunning(false);
        return;
      }
      setSnapshot(next);
      if (next.finished) setRunning(false);
    }, 1000 / speed);
    return () => window.clearInterval(timer);
  }, [running, speed, market]);

  const play = () => {
    if (market.finished) {
      market.reset();
      setSnapshot(undefined);
    }
    setRunning(true);
  };

  const step = () => {
    const next = market.step();
    if (next) setSnapshot(next);
  };

  const reset = () => {
    setRunning(false);
    market.reset();
    setSnapshot(undefined);
  };

  const newSession = () => {
    setRunning(false);
    market.reset(`session-${Date.now().toString(36)}`);
    setSeed(market.seed);
    setSnapshot(undefined);
  };

  return {
    snapshot,
    history: market.history(),
    running,
    speed,
    seed,
    title: market.title,
    lastTick: market.lastTick,
    candles: (periodTicks) => market.candles(periodTicks),
    play,
    pause: () => setRunning(false),
    step,
    reset,
    newSession,
    setSpeed,
  };
}

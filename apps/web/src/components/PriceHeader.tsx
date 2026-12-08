import type { PriceDirection, SessionStatus } from "../lib/market-view";

interface PriceHeaderProps {
  symbol: string;
  priceText: string;
  direction: PriceDirection;
  timeText: string;
  tickText: string;
  status: SessionStatus;
  progress: number;
}

const STATUS_TEXT: Record<SessionStatus, string> = {
  ready: "Ready",
  running: "Live",
  paused: "Paused",
  finished: "Market closed",
};

const ARROW: Record<PriceDirection, string> = { up: "▲", down: "▼", flat: "•" };

export function PriceHeader(props: PriceHeaderProps) {
  return (
    <section className="card price-card" aria-label="Last traded price">
      <div className="price-top">
        <span className="symbol">{props.symbol}</span>
        <span className={`chip chip-${props.status}`}>
          {STATUS_TEXT[props.status]}
        </span>
      </div>
      <div className={`price price-${props.direction}`} aria-live="polite">
        <span className="arrow" aria-hidden="true">
          {ARROW[props.direction]}
        </span>
        {props.priceText}
      </div>
      <div className="price-meta">
        <span>{props.timeText}</span>
        <span>{props.tickText}</span>
      </div>
      <div
        className="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(props.progress)}
      >
        <div
          className="progress-fill"
          style={{ width: `${props.progress}%` }}
        />
      </div>
    </section>
  );
}

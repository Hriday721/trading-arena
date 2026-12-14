import { useState } from "react";
import type { MouseEvent } from "react";
import type { Candle } from "@arena/engine";
import type { NewsItem } from "../lib/market-view";
import {
  candleAtTick,
  candleBodyWidth,
  candleDirection,
  linearScale,
  niceTicks,
  paddedPriceDomain,
  round2,
  tickAtX,
  timeAxisTicks,
} from "./chart-math";

const VIEW_WIDTH = 900;
const VIEW_HEIGHT = 446;
const LEFT = 14;
const RIGHT = VIEW_WIDTH - 94;
const PRICE_TOP = 44;
const PRICE_BOTTOM = 330;
const VOLUME_TOP = 346;
const VOLUME_BOTTOM = 404;
const AXIS_Y = 430;

export interface CandleChartProps {
  candles: readonly Candle[];
  periodTicks: number;
  lastTick: number;
  lastPrice: number | undefined;
  news: readonly NewsItem[];
  fairValues?: readonly number[];
  formatPrice: (paise: number) => string;
  timeLabel: (tick: number) => string;
}

export function CandleChart(props: CandleChartProps) {
  const {
    candles,
    periodTicks,
    lastTick,
    lastPrice,
    news,
    fairValues,
    formatPrice,
    timeLabel,
  } = props;
  const [hoverTick, setHoverTick] = useState<number | undefined>(undefined);

  const plotWidth = RIGHT - LEFT;
  const x = linearScale([0, lastTick], [LEFT, RIGHT]);
  const domain = paddedPriceDomain(candles, fairValues ?? []);
  const y = linearScale(domain, [PRICE_BOTTOM, PRICE_TOP]);
  const maxVolume = Math.max(1, ...candles.map((candle) => candle.volume));
  const volumeY = linearScale([0, maxVolume], [VOLUME_BOTTOM, VOLUME_TOP + 6]);
  const bodyWidth = candleBodyWidth(plotWidth, lastTick, periodTicks);
  const hasData = candles.length > 0;

  const hovered =
    hoverTick === undefined
      ? undefined
      : candleAtTick(candles, hoverTick, periodTicks);
  const shown = hovered ?? candles[candles.length - 1];
  const latest = candles[candles.length - 1];

  const onMove = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const svgX = ((event.clientX - box.left) / box.width) * VIEW_WIDTH;
    setHoverTick(
      svgX < LEFT || svgX > RIGHT
        ? undefined
        : tickAtX(svgX, LEFT, plotWidth, lastTick),
    );
  };

  const priceGrid = hasData ? niceTicks(domain, 5) : [];
  const lastLineY =
    hasData && lastPrice !== undefined
      ? Math.min(PRICE_BOTTOM, Math.max(PRICE_TOP, y(lastPrice)))
      : undefined;

  return (
    <svg
      className="chart-svg"
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      role="img"
      aria-label="Candlestick chart of the traded price"
      onMouseMove={onMove}
      onMouseLeave={() => setHoverTick(undefined)}
    >
      <rect
        className="chart-panel"
        x={LEFT}
        y={PRICE_TOP}
        width={plotWidth}
        height={PRICE_BOTTOM - PRICE_TOP}
      />
      <rect
        className="chart-panel"
        x={LEFT}
        y={VOLUME_TOP}
        width={plotWidth}
        height={VOLUME_BOTTOM - VOLUME_TOP}
      />

      {priceGrid.map((price) => (
        <g key={price}>
          <line
            className="grid"
            x1={LEFT}
            x2={RIGHT}
            y1={round2(y(price))}
            y2={round2(y(price))}
          />
          <text className="axis-label" x={RIGHT + 8} y={round2(y(price) + 4)}>
            {formatPrice(price)}
          </text>
        </g>
      ))}

      {timeAxisTicks(lastTick).map((tick) => (
        <g key={tick}>
          <line
            className="grid vertical"
            x1={round2(x(tick))}
            x2={round2(x(tick))}
            y1={PRICE_TOP}
            y2={VOLUME_BOTTOM}
          />
          <text
            className={`axis-label ${tick === 0 ? "first" : "centred"}`}
            x={round2(x(tick))}
            y={AXIS_Y}
          >
            {timeLabel(tick)}
          </text>
        </g>
      ))}

      {news.map((item, index) => {
        const position = round2(x(item.tick));
        const nearRight = position > RIGHT - 230;
        return (
          <g key={`${item.tick}-${item.headline}`}>
            <line
              className="news-line"
              x1={position}
              x2={position}
              y1={PRICE_TOP}
              y2={VOLUME_BOTTOM}
            />
            <text
              className="news-label"
              x={position + (nearRight ? -6 : 6)}
              y={PRICE_TOP + 14 + (index % 3) * 14}
              textAnchor={nearRight ? "end" : "start"}
            >
              {`${timeLabel(item.tick)} ${item.headline.length > 38 ? `${item.headline.slice(0, 37)}…` : item.headline}`}
            </text>
          </g>
        );
      })}

      {fairValues && fairValues.length > 1 ? (
        <polyline
          className="fair-line"
          points={fairValues
            .map((value, tick) => `${round2(x(tick))},${round2(y(value))}`)
            .join(" ")}
        />
      ) : null}

      {candles.map((candle) => {
        const centre = round2(x(candle.startTick + periodTicks / 2));
        const direction = candleDirection(candle);
        const top = y(Math.max(candle.open, candle.close));
        const height = Math.max(
          1.5,
          y(Math.min(candle.open, candle.close)) - top,
        );
        return (
          <g key={candle.index} className={`candle ${direction}`}>
            <line
              className="wick"
              x1={centre}
              x2={centre}
              y1={round2(y(candle.high))}
              y2={round2(y(candle.low))}
            />
            <rect
              className="body"
              x={round2(centre - bodyWidth / 2)}
              y={round2(top)}
              width={round2(bodyWidth)}
              height={round2(height)}
            />
          </g>
        );
      })}

      {candles.map((candle) => {
        const centre = x(candle.startTick + periodTicks / 2);
        return (
          <rect
            key={candle.index}
            className={`volume ${candleDirection(candle)}`}
            x={round2(centre - bodyWidth / 2)}
            y={round2(volumeY(candle.volume))}
            width={round2(bodyWidth)}
            height={round2(VOLUME_BOTTOM - volumeY(candle.volume))}
          />
        );
      })}

      {lastLineY !== undefined && lastPrice !== undefined && latest ? (
        <g className={`last-price ${candleDirection(latest)}`}>
          <line
            className="last-line"
            x1={LEFT}
            x2={RIGHT}
            y1={round2(lastLineY)}
            y2={round2(lastLineY)}
          />
          <rect
            className="last-tag"
            x={RIGHT + 4}
            y={round2(lastLineY - 10)}
            width={86}
            height={20}
            rx={4}
          />
          <text
            className="last-tag-text"
            x={RIGHT + 47}
            y={round2(lastLineY + 4)}
          >
            {formatPrice(lastPrice)}
          </text>
        </g>
      ) : null}

      {hovered ? (
        <line
          className="crosshair"
          x1={round2(x(hovered.startTick + periodTicks / 2))}
          x2={round2(x(hovered.startTick + periodTicks / 2))}
          y1={PRICE_TOP}
          y2={VOLUME_BOTTOM}
        />
      ) : null}

      {shown ? (
        <text className={`legend ${candleDirection(shown)}`} x={LEFT} y={26}>
          <tspan className="legend-time">{timeLabel(shown.startTick)}</tspan>
          <tspan className="legend-key" dx="14">
            O
          </tspan>
          <tspan dx="4">{formatPrice(shown.open)}</tspan>
          <tspan className="legend-key" dx="12">
            H
          </tspan>
          <tspan dx="4">{formatPrice(shown.high)}</tspan>
          <tspan className="legend-key" dx="12">
            L
          </tspan>
          <tspan dx="4">{formatPrice(shown.low)}</tspan>
          <tspan className="legend-key" dx="12">
            C
          </tspan>
          <tspan dx="4">{formatPrice(shown.close)}</tspan>
          <tspan className="legend-key" dx="12">
            Vol
          </tspan>
          <tspan dx="4">{shown.volume}</tspan>
        </text>
      ) : null}

      {!hasData ? (
        <text
          className="empty-note"
          x={(LEFT + RIGHT) / 2}
          y={(PRICE_TOP + PRICE_BOTTOM) / 2}
        >
          Press Start to watch the candles draw
        </text>
      ) : null}
    </svg>
  );
}

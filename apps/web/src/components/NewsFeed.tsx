import type { NewsItem } from "../lib/market-view";

interface NewsFeedProps {
  items: NewsItem[];
  timeLabel: (tick: number) => string;
}

export function NewsFeed({ items, timeLabel }: NewsFeedProps) {
  return (
    <section className="card news" aria-label="News">
      <h2>News</h2>
      {items.length === 0 ? (
        <p className="muted">
          Quiet so far. Headlines appear here the moment they hit the market.
        </p>
      ) : (
        <ul>
          {[...items].reverse().map((item) => (
            <li key={`${item.tick}-${item.headline}`}>
              <span className="news-time">{timeLabel(item.tick)}</span>
              <span>{item.headline}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

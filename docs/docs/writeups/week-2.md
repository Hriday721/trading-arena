# Week 2: giving my order book a market around it

Last week I built a stock exchange's order book. This week I gave it a world to live in: a clock, repeatable randomness, scenarios written as data files, and a crowd of trading bots.

![A simulated trading session](../charts/week-2-session.svg)

_One simulated session: traded candles, the hidden fair value they follow, volume, and the stop-losses waiting underneath. 10 trades._

## What I built

- A simulation clock that maps tick 0 to 9:15 and the last tick to 15:30 on an NSE-style day
- A seeded random generator, so the same seed always gives the same market
- Scenario files (JSON) that describe a story: ranges, trends, volatile stretches and timed news
- A market maker that quotes both sides, noise traders, trend followers, mean-reverters, and retail traders who put their stop-losses just under obvious support
- Candles and statistics to check whether the result behaves like a real market

About 240 automated tests pass, and every run can be replayed exactly from its event log.

## What the bots taught me

Momentum bots made money in the trend and mean-reverters fought it. Retail stop-losses piled up in the same price band, mostly just under a round number or a recent low. A randomly scattered set of stops spread out far more. That pile is exactly what the Arena's stop hunt will exploit.

## One decision, and why

I checked whether my market looked real, and at first it did not. With steady volatility, returns were almost bell-shaped (fat tails about 1) and big moves did not come in streaks (autocorrelation of absolute returns about 0.03). Real markets have much fatter tails, and calm and wild stretches that cluster. I added an optional volatility-clustering model (GARCH) to the scenario format, and measured again: fat tails about 1.9 to 3.6, and streaks of about 0.12 to 0.18, with the direction of the next move still unpredictable. I compared against standard stylised facts, not real exchange data, so it is a plausibility check, not a calibration.

## What went wrong

The checks failed first. That is the point of writing them before the fix.

## Next

Week 3: the first screen. A candlestick chart, an order panel, and a retail trader who can actually play against these bots.

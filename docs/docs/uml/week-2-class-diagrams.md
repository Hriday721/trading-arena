# Trading Arena engine: Week 2 class diagrams (v0.2)

These add to the Week 1 diagrams. `OrderBook` is unchanged and shown only where bots use it.

## Bots and the runner

```mermaid
classDiagram
  direction LR

  class Bot {
    <<interface>>
    +string id
    +onTick(context) BotAction[]
  }

  class NoiseTrader {
    -NoiseConfig config
    +onTick(context) BotAction[]
  }

  class MarketMaker {
    -MarketMakerConfig config
    +onTick(context) BotAction[]
  }

  class TrendFollower {
    -TrendFollowerConfig config
    -number[] prices
    +onTick(context) BotAction[]
  }

  class MeanReverter {
    -MeanReverterConfig config
    -number[] prices
    +onTick(context) BotAction[]
  }

  class RetailStopTrader {
    -RetailConfig config
    -number[] prices
    -number entryTick
    -number cooldownUntil
    +onTick(context) BotAction[]
    -protectiveStop(context) BotAction
  }

  class BotContext {
    <<interface>>
    +number tick
    +number fairValue
    +number referencePrice
    +number tickSize
    +BookView book
    +SeededRandom random
    +OpenOrder[] openOrders
    +number position
  }

  class BotAction {
    <<union>>
  }

  class OpenOrder {
    <<interface>>
    +string id
    +number placedTick
  }

  class BotRunner {
    +OrderBook book
    +RunnerStats stats
    -Bot[] bots
    -Map streams
    -Map counters
    -Map open
    -Map holdings
    +step(tick, fairValue) number
    +positionOf(botId) number
    +positions() Record
    -refreshOpenOrders(botId) OpenOrder[]
    -apply(botId, tick, action) void
    -recordHoldings(trades) void
  }

  class Simulation {
    <<module>>
    +runSimulation(driver, bots, options) SimulationResult
  }

  class SeededRandom {
    +number seed
    +next() number
    +int(min, max) number
    +chance(probability) boolean
    +pick(items) T
    +normal(mean, standardDeviation) number
    +fork(label) SeededRandom
  }

  class OrderBook {
    +place(order) PlaceResult
    +cancel(orderId) boolean
    +midPrice() number
    +hasOrder(orderId) boolean
  }

  Bot <|.. NoiseTrader
  Bot <|.. MarketMaker
  Bot <|.. TrendFollower
  Bot <|.. MeanReverter
  Bot <|.. RetailStopTrader
  Bot ..> BotContext : reads
  Bot ..> BotAction : returns
  BotContext *-- OpenOrder : openOrders
  BotContext --> SeededRandom : random
  BotRunner o-- Bot : runs in order
  BotRunner ..> BotContext : builds each tick
  BotRunner *-- SeededRandom : one stream per bot
  BotRunner --> OrderBook : places and cancels orders
  Simulation ..> BotRunner : uses
```

## Scenarios, time, candles and statistics

```mermaid
classDiagram
  direction LR

  class Scenario {
    <<interface>>
    +string id
    +string title
    +ScenarioSource source
    +seed string or number
    +number difficulty
    +number ticks
    +number tickSeconds
    +ScenarioPhase[] phases
    +ScenarioEvent[] events
    +string[] concepts
  }

  class ScenarioPhase {
    <<interface>>
    +number startTick
    +Regime regime
    +number drift
    +number volatility
    +number center
    +number reversion
  }

  class ScenarioEvent {
    <<interface>>
    +number tick
    +string headline
    +number shock
    +number volatilityMultiplier
    +number volatilityTicks
  }

  class VolatilityClustering {
    <<interface>>
    +number reaction
    +number persistence
  }

  class ScenarioDriver {
    +Scenario scenario
    -number[] path
    +ticks number
    +fairValueAt(tick) number
    +fairValues() number[]
    +phaseAt(tick) ScenarioPhase
    +regimeAt(tick) Regime
    +volatilityAt(tick) number
    +newsAt(tick) ScenarioEvent[]
  }

  class ScenarioTools {
    <<module>>
    +validateScenario(input) ScenarioParseResult
    +parseScenarioJson(text) ScenarioParseResult
    +buildFairValuePath(scenario) number[]
    +roundToTick(price, tickSize) number
  }

  class SeededRandom {
    +fork(label) SeededRandom
    +normal(mean, standardDeviation) number
  }

  class SimulationClock {
    +number secondsPerTick
    +number lastTick
    +tick number
    +advance() boolean
    +timeLabel(tick) string
    +tickAt(label) number
  }

  class MarketProfile {
    <<interface>>
    +string name
    +string currency
    +number tickSize
    +number lotSize
    +number openMinute
    +number closeMinute
  }

  class Trade {
    <<interface>>
    +number sequence
    +number price
    +number quantity
    +number timestamp
  }

  class Candle {
    <<interface>>
    +number index
    +number startTick
    +number endTick
    +number open
    +number high
    +number low
    +number close
    +number volume
    +number trades
    +number vwap
  }

  class Candles {
    <<module>>
    +buildCandles(trades, options) Candle[]
    +closeToCloseReturns(candles) number[]
  }

  class ReturnReport {
    <<interface>>
    +number count
    +number mean
    +number standardDeviation
    +number skewness
    +number excessKurtosis
    +number returnAutocorrelation
    +number[] absoluteReturnAutocorrelation
  }

  class Statistics {
    <<module>>
    +autocorrelation(values, lag) number
    +excessKurtosis(values) number
    +describeReturns(returns) ReturnReport
  }

  class SessionChart {
    <<module>>
    +renderSessionSvg(input) string
  }

  Scenario *-- ScenarioPhase : phases
  Scenario *-- ScenarioEvent : events
  Scenario o-- VolatilityClustering : optional
  ScenarioDriver --> Scenario : scenario
  ScenarioDriver ..> SeededRandom : fork fair-value
  ScenarioDriver ..> ScenarioTools : validates and builds path
  SimulationClock --> MarketProfile : profile
  Candles ..> Trade : groups
  Candles ..> Candle : builds
  Statistics ..> ReturnReport : builds
  SessionChart ..> Candle : draws
```

Notes: `BotAction`, `Regime`, and the config types are TypeScript union or helper types and are not drawn in full. `ScenarioTools`, `Candles`, `Statistics`, `SessionChart`, and `Simulation` are groups of functions, shown with the «module» marker.

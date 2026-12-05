import { SeededRandom } from "./random";
import { validateScenario } from "./scenario";
import type {
  Regime,
  Scenario,
  ScenarioEvent,
  ScenarioPhase,
} from "./scenario";

export function phaseForTick(
  phases: readonly ScenarioPhase[],
  tick: number,
): ScenarioPhase {
  for (let i = phases.length - 1; i >= 0; i--) {
    if (phases[i].startTick <= tick) return phases[i];
  }
  return phases[0];
}

export function volatilityForTick(scenario: Scenario, tick: number): number {
  let multiplier = 1;
  for (const event of scenario.events) {
    if (
      event.volatilityMultiplier === undefined ||
      event.volatilityTicks === undefined
    )
      continue;
    if (tick >= event.tick && tick < event.tick + event.volatilityTicks) {
      multiplier = Math.max(multiplier, event.volatilityMultiplier);
    }
  }
  return phaseForTick(scenario.phases, tick).volatility * multiplier;
}

export function buildFairValuePath(scenario: Scenario): number[] {
  const random = new SeededRandom(scenario.seed).fork("fair-value");
  const clustering = scenario.volatilityClustering;
  let price = scenario.instrument.startPrice;
  let varianceFactor = 1;
  const prices = [price];

  for (let tick = 1; tick <= scenario.ticks; tick++) {
    const phase = phaseForTick(scenario.phases, tick);
    let volatility = volatilityForTick(scenario, tick);
    if (clustering) volatility *= Math.sqrt(varianceFactor);

    const shock = random.normal();
    let logReturn =
      phase.drift - 0.5 * volatility * volatility + volatility * shock;
    if (
      phase.regime === "range" &&
      phase.center !== undefined &&
      phase.reversion !== undefined
    ) {
      logReturn += phase.reversion * (Math.log(phase.center) - Math.log(price));
    }
    for (const event of scenario.events) {
      if (event.tick === tick) logReturn += event.shock;
    }

    price *= Math.exp(logReturn);
    prices.push(price);

    if (clustering) {
      varianceFactor =
        1 -
        clustering.reaction -
        clustering.persistence +
        varianceFactor *
          (clustering.reaction * shock * shock + clustering.persistence);
    }
  }
  return prices;
}

export function roundToTick(price: number, tickSize: number): number {
  if (!Number.isInteger(tickSize) || tickSize <= 0) {
    throw new Error("tickSize must be a whole number above zero");
  }
  return Math.max(tickSize, Math.round(price / tickSize) * tickSize);
}

export class ScenarioDriver {
  readonly scenario: Scenario;
  private readonly path: number[];

  constructor(scenario: Scenario) {
    const checked = validateScenario(scenario);
    if (!checked.ok) {
      throw new Error(`Invalid scenario: ${checked.errors.join("; ")}`);
    }
    this.scenario = checked.scenario;
    this.path = buildFairValuePath(this.scenario);
  }

  get ticks(): number {
    return this.scenario.ticks;
  }

  fairValueAt(tick: number): number {
    this.assertTick(tick);
    return this.path[tick];
  }

  fairValues(): number[] {
    return [...this.path];
  }

  phaseAt(tick: number): ScenarioPhase {
    this.assertTick(tick);
    return phaseForTick(this.scenario.phases, tick);
  }

  regimeAt(tick: number): Regime {
    return this.phaseAt(tick).regime;
  }

  volatilityAt(tick: number): number {
    this.assertTick(tick);
    return volatilityForTick(this.scenario, tick);
  }

  newsAt(tick: number): ScenarioEvent[] {
    this.assertTick(tick);
    return this.scenario.events
      .filter((event) => event.tick === tick)
      .map((event) => ({ ...event }));
  }

  private assertTick(tick: number): void {
    if (!Number.isInteger(tick) || tick < 0 || tick > this.scenario.ticks) {
      throw new RangeError(
        `Tick ${tick} is outside the scenario (0 to ${this.scenario.ticks})`,
      );
    }
  }
}

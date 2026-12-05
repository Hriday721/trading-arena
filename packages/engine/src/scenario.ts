export type Regime = "trend" | "range" | "volatile";

export type ScenarioSource = "authored" | "generated" | "market-inspired";

export interface ScenarioPhase {
  startTick: number;
  regime: Regime;
  drift: number;
  volatility: number;
  center?: number;
  reversion?: number;
}

export interface ScenarioEvent {
  tick: number;
  headline: string;
  shock: number;
  volatilityMultiplier?: number;
  volatilityTicks?: number;
}

export interface VolatilityClustering {
  reaction: number;
  persistence: number;
}

export interface Scenario {
  id: string;
  title: string;
  source: ScenarioSource;
  seed: string | number;
  description?: string;
  difficulty?: number;
  instrument: { symbol: string; startPrice: number };
  ticks: number;
  tickSeconds: number;
  volatilityClustering?: VolatilityClustering;
  phases: ScenarioPhase[];
  events: ScenarioEvent[];
  concepts: string[];
}

export type ScenarioParseResult =
  | { ok: true; scenario: Scenario }
  | { ok: false; errors: string[] };

const REGIMES: readonly Regime[] = ["trend", "range", "volatile"];
const SOURCES: readonly ScenarioSource[] = [
  "authored",
  "generated",
  "market-inspired",
];
const TOP_FIELDS = [
  "id",
  "title",
  "source",
  "seed",
  "description",
  "difficulty",
  "instrument",
  "ticks",
  "tickSeconds",
  "volatilityClustering",
  "phases",
  "events",
  "concepts",
];
const INSTRUMENT_FIELDS = ["symbol", "startPrice"];
const CLUSTERING_FIELDS = ["reaction", "persistence"];
const PHASE_FIELDS = [
  "startTick",
  "regime",
  "drift",
  "volatility",
  "center",
  "reversion",
];
const EVENT_FIELDS = [
  "tick",
  "headline",
  "shock",
  "volatilityMultiplier",
  "volatilityTicks",
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isWhole = (value: unknown): value is number =>
  isNumber(value) && Number.isInteger(value);
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

function rejectUnknownFields(
  where: string,
  record: Record<string, unknown>,
  allowed: readonly string[],
  errors: string[],
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key))
      errors.push(
        `${where} has an unknown field "${key}" (check the spelling)`,
      );
  }
}

export function validateScenario(input: unknown): ScenarioParseResult {
  if (!isRecord(input))
    return { ok: false, errors: ["The scenario must be a JSON object"] };

  const errors: string[] = [];
  rejectUnknownFields("The scenario", input, TOP_FIELDS, errors);

  if (!isText(input.id)) errors.push("id must be non-empty text");
  if (!isText(input.title)) errors.push("title must be non-empty text");
  if (!SOURCES.includes(input.source as ScenarioSource)) {
    errors.push(`source must be one of: ${SOURCES.join(", ")}`);
  }
  if (!isNumber(input.seed) && !isText(input.seed))
    errors.push("seed must be a number or non-empty text");
  if (
    input.description !== undefined &&
    typeof input.description !== "string"
  ) {
    errors.push("description must be text");
  }
  if (
    input.difficulty !== undefined &&
    (!isWhole(input.difficulty) || input.difficulty < 1 || input.difficulty > 5)
  ) {
    errors.push("difficulty must be a whole number from 1 to 5");
  }

  if (!isRecord(input.instrument)) {
    errors.push("instrument must be an object with a symbol and a startPrice");
  } else {
    rejectUnknownFields(
      "instrument",
      input.instrument,
      INSTRUMENT_FIELDS,
      errors,
    );
    if (!isText(input.instrument.symbol))
      errors.push("instrument.symbol must be non-empty text");
    if (
      !isWhole(input.instrument.startPrice) ||
      input.instrument.startPrice <= 0
    ) {
      errors.push(
        "instrument.startPrice must be a whole number of paise above zero",
      );
    }
  }

  if (!isWhole(input.ticks) || input.ticks < 1)
    errors.push("ticks must be a whole number of at least 1");
  if (!isWhole(input.tickSeconds) || input.tickSeconds < 1) {
    errors.push("tickSeconds must be a whole number of at least 1");
  }
  const lastTick = isWhole(input.ticks)
    ? input.ticks
    : Number.POSITIVE_INFINITY;

  if (input.volatilityClustering !== undefined) {
    const clustering = input.volatilityClustering;
    if (!isRecord(clustering)) {
      errors.push(
        "volatilityClustering must be an object with a reaction and a persistence",
      );
    } else {
      rejectUnknownFields(
        "volatilityClustering",
        clustering,
        CLUSTERING_FIELDS,
        errors,
      );
      if (!isNumber(clustering.reaction) || clustering.reaction < 0) {
        errors.push(
          "volatilityClustering.reaction must be a number, zero or more",
        );
      }
      if (!isNumber(clustering.persistence) || clustering.persistence < 0) {
        errors.push(
          "volatilityClustering.persistence must be a number, zero or more",
        );
      }
      if (
        isNumber(clustering.reaction) &&
        isNumber(clustering.persistence) &&
        clustering.reaction + clustering.persistence >= 1
      ) {
        errors.push(
          "volatilityClustering: reaction plus persistence must be below 1",
        );
      }
    }
  }

  if (!Array.isArray(input.phases) || input.phases.length === 0) {
    errors.push("phases must be a list with at least one phase");
  } else {
    let previousStart = -1;
    input.phases.forEach((phase: unknown, i: number) => {
      const where = `phases[${i}]`;
      if (!isRecord(phase)) {
        errors.push(`${where} must be an object`);
        return;
      }
      rejectUnknownFields(where, phase, PHASE_FIELDS, errors);
      if (
        !isWhole(phase.startTick) ||
        phase.startTick < 0 ||
        phase.startTick > lastTick
      ) {
        errors.push(
          `${where}.startTick must be a whole number from 0 to ${input.ticks}`,
        );
      } else {
        if (i === 0 && phase.startTick !== 0)
          errors.push("phases[0].startTick must be 0");
        if (i > 0 && phase.startTick <= previousStart) {
          errors.push(
            `${where}.startTick must be larger than the previous phase's startTick`,
          );
        }
        previousStart = phase.startTick;
      }
      if (!REGIMES.includes(phase.regime as Regime)) {
        errors.push(`${where}.regime must be one of: ${REGIMES.join(", ")}`);
      }
      if (!isNumber(phase.drift))
        errors.push(`${where}.drift must be a number`);
      if (!isNumber(phase.volatility) || phase.volatility < 0) {
        errors.push(`${where}.volatility must be a number, zero or more`);
      }
      if (phase.regime === "range") {
        if (!isWhole(phase.center) || phase.center <= 0) {
          errors.push(
            `${where}.center must be a whole number of paise above zero for a range phase`,
          );
        }
        if (
          !isNumber(phase.reversion) ||
          phase.reversion <= 0 ||
          phase.reversion > 1
        ) {
          errors.push(
            `${where}.reversion must be above 0 and at most 1 for a range phase`,
          );
        }
      } else if (phase.center !== undefined || phase.reversion !== undefined) {
        errors.push(`${where}: center and reversion are only for range phases`);
      }
    });
  }

  if (input.events !== undefined && !Array.isArray(input.events)) {
    errors.push("events must be a list");
  } else {
    (input.events ?? []).forEach((event: unknown, i: number) => {
      const where = `events[${i}]`;
      if (!isRecord(event)) {
        errors.push(`${where} must be an object`);
        return;
      }
      rejectUnknownFields(where, event, EVENT_FIELDS, errors);
      if (!isWhole(event.tick) || event.tick < 1 || event.tick > lastTick) {
        errors.push(
          `${where}.tick must be a whole number from 1 to ${input.ticks}`,
        );
      }
      if (!isText(event.headline))
        errors.push(`${where}.headline must be non-empty text`);
      if (!isNumber(event.shock) || Math.abs(event.shock) > 0.5) {
        errors.push(
          `${where}.shock must be a number between -0.5 and 0.5 (0.01 means about +1%)`,
        );
      }
      const hasMultiplier = event.volatilityMultiplier !== undefined;
      const hasTicks = event.volatilityTicks !== undefined;
      if (hasMultiplier !== hasTicks) {
        errors.push(
          `${where}: volatilityMultiplier and volatilityTicks must be given together`,
        );
      } else if (hasMultiplier) {
        if (
          !isNumber(event.volatilityMultiplier) ||
          event.volatilityMultiplier < 1
        ) {
          errors.push(
            `${where}.volatilityMultiplier must be a number of at least 1`,
          );
        }
        if (!isWhole(event.volatilityTicks) || event.volatilityTicks < 1) {
          errors.push(
            `${where}.volatilityTicks must be a whole number of at least 1`,
          );
        }
      }
    });
  }

  if (
    input.concepts !== undefined &&
    (!Array.isArray(input.concepts) || !input.concepts.every(isText))
  ) {
    errors.push("concepts must be a list of non-empty text");
  }

  if (errors.length > 0) return { ok: false, errors };

  const copy = structuredClone(input) as unknown as Scenario;
  return {
    ok: true,
    scenario: {
      ...copy,
      events: copy.events ?? [],
      concepts: copy.concepts ?? [],
    },
  };
}

export function parseScenarioJson(text: string): ScenarioParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown problem";
    return { ok: false, errors: [`The text is not valid JSON: ${reason}`] };
  }
  return validateScenario(data);
}

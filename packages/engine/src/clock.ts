import type { MarketProfile } from "./market-profile";

export class SimulationClock {
  readonly secondsPerTick: number;
  readonly lastTick: number;
  private readonly profile: MarketProfile;
  private current = 0;

  constructor(profile: MarketProfile, secondsPerTick = 60) {
    const sessionSeconds = (profile.closeMinute - profile.openMinute) * 60;
    if (sessionSeconds <= 0) {
      throw new Error("The market must close after it opens");
    }
    if (!Number.isInteger(secondsPerTick) || secondsPerTick <= 0) {
      throw new Error("secondsPerTick must be a whole number above zero");
    }
    if (sessionSeconds % secondsPerTick !== 0) {
      throw new Error(
        `secondsPerTick must divide the ${sessionSeconds}-second session evenly`,
      );
    }
    this.profile = profile;
    this.secondsPerTick = secondsPerTick;
    this.lastTick = sessionSeconds / secondsPerTick;
  }

  get tick(): number {
    return this.current;
  }

  get totalTicks(): number {
    return this.lastTick + 1;
  }

  isLastTick(): boolean {
    return this.current >= this.lastTick;
  }

  advance(): boolean {
    if (this.isLastTick()) return false;
    this.current += 1;
    return true;
  }

  reset(): void {
    this.current = 0;
  }

  timeLabel(tick = this.current): string {
    if (!Number.isInteger(tick) || tick < 0 || tick > this.lastTick) {
      throw new RangeError(
        `Tick ${tick} is outside the session (0 to ${this.lastTick})`,
      );
    }
    const totalSeconds =
      this.profile.openMinute * 60 + tick * this.secondsPerTick;
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const clock = `${pad(hours)}:${pad(minutes)}`;
    return this.secondsPerTick % 60 === 0 ? clock : `${clock}:${pad(seconds)}`;
  }

  tickAt(label: string): number | undefined {
    const match = /^(\d{1,2}):(\d{2})$/.exec(label);
    if (!match) return undefined;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return undefined;
    const secondsSinceOpen =
      (hours * 60 + minutes - this.profile.openMinute) * 60;
    if (secondsSinceOpen < 0 || secondsSinceOpen % this.secondsPerTick !== 0)
      return undefined;
    const tick = secondsSinceOpen / this.secondsPerTick;
    return tick <= this.lastTick ? tick : undefined;
  }
}

export function runSession(
  clock: SimulationClock,
  onTick: (tick: number) => void,
): number {
  clock.reset();
  let ticksRun = 0;
  do {
    onTick(clock.tick);
    ticksRun += 1;
  } while (clock.advance());
  return ticksRun;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

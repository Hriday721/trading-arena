import type { SessionStatus } from "../lib/market-view";

interface ControlsProps {
  status: SessionStatus;
  speed: number;
  speeds: readonly number[];
  onPlay: () => void;
  onPause: () => void;
  onStep: () => void;
  onReset: () => void;
  onNewSession: () => void;
  onSpeedChange: (ticksPerSecond: number) => void;
}

export function Controls(props: ControlsProps) {
  const running = props.status === "running";
  const finished = props.status === "finished";

  return (
    <section className="card controls" aria-label="Controls">
      <div className="button-row">
        {running ? (
          <button className="button primary" onClick={props.onPause}>
            Pause
          </button>
        ) : (
          <button className="button primary" onClick={props.onPlay}>
            {finished
              ? "Play again"
              : props.status === "ready"
                ? "Start"
                : "Resume"}
          </button>
        )}
        <button
          className="button"
          onClick={props.onStep}
          disabled={running || finished}
        >
          Step
        </button>
        <button className="button" onClick={props.onReset}>
          Reset
        </button>
        <button className="button" onClick={props.onNewSession}>
          New session
        </button>
      </div>
      <div className="speed-row">
        <span className="muted">Speed</span>
        {props.speeds.map((speed) => (
          <button
            key={speed}
            className={`button small ${props.speed === speed ? "active" : ""}`}
            onClick={() => props.onSpeedChange(speed)}
            aria-pressed={props.speed === speed}
          >
            {speed}×
          </button>
        ))}
        <span className="muted">ticks per second</span>
      </div>
    </section>
  );
}

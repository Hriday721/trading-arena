export interface Stat {
  label: string;
  value: string;
  note?: string;
}

export function StatGrid({ stats }: { stats: Stat[] }) {
  return (
    <section className="stat-grid" aria-label="Market statistics">
      {stats.map((stat) => (
        <div className="card stat" key={stat.label}>
          <div className="stat-label">{stat.label}</div>
          <div className="stat-value">{stat.value}</div>
          {stat.note ? <div className="stat-note">{stat.note}</div> : null}
        </div>
      ))}
    </section>
  );
}

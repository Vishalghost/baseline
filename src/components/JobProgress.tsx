interface Props {
  stage: string;
  percent: number;
}

export function JobProgress({ stage, percent }: Props) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div role="status" aria-live="polite">
      <p className="progress-label">
        <span>{stage}</span>
        <span className="num">{pct}%</span>
      </p>
      <div
        className="progress"
        role="progressbar"
        aria-label={stage}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

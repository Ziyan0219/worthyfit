export function ScoreTile({
  score,
  confidence,
  label,
}: {
  score: number;
  confidence: number;
  label: string;
}) {
  const clamped = Math.max(0, Math.min(1, confidence));
  return (
    <div className="wf-score-tile">
      <strong>{score.toFixed(0)}</strong>
      <span>{label}</span>
      <meter min={0} max={1} value={clamped} aria-label={`${label} confidence`} />
      <small>{Math.round(clamped * 100)}% confidence</small>
    </div>
  );
}

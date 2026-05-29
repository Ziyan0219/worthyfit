export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="wf-empty">
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  );
}

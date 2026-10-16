export default function AdminLoading() {
  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-6 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <div className="h-10 w-40 rounded-md bg-surface-muted" />
        <div className="h-5 w-96 rounded-md bg-surface-muted" />
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-border bg-surface" />
    </main>
  );
}

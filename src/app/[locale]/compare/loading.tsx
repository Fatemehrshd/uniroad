import { COMPARE_LIMIT } from "@/lib/lists";

export default function CompareLoading() {
  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <div className="h-10 w-72 rounded-md bg-surface-muted" />
        <div className="h-5 w-64 rounded-md bg-surface-muted" />
      </div>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: COMPARE_LIMIT }, (_, index) => (
          <div key={index} className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
        ))}
      </div>
    </main>
  );
}

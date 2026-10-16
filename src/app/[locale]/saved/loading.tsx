import { CardsSkeleton } from "@/components/states/skeletons";

export default function SavedLoading() {
  return (
    <main className="mx-auto flex w-full max-w-[1312px] flex-col gap-8 px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-2">
        <div className="h-10 w-80 rounded-md bg-surface-muted" />
        <div className="h-5 w-64 rounded-md bg-surface-muted" />
      </div>
      <CardsSkeleton />
    </main>
  );
}

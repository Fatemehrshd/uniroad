import { Skeleton } from "@/components/ui/skeleton";

/* Skeletons in the shape of the real blocks: the filter card, the featured photo,
   a university card and the university page. Used by `loading.tsx` files and by the
   Suspense fallbacks inside the pages, so both look the same. */

export function FilterPanelSkeleton() {
  return (
    <div className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-5 sm:p-6">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-5 w-28" />
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-8 w-24 rounded-pill" />
        <Skeleton className="h-8 w-28 rounded-pill" />
        <Skeleton className="h-8 w-20 rounded-pill" />
      </div>
      <Skeleton className="h-5 w-20" />
      <Skeleton className="h-10 w-64 rounded-pill" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </div>
  );
}

export function FeaturedPanelSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface">
      <Skeleton className="h-64 w-full rounded-none sm:h-80" />
      <div className="flex flex-col gap-2 p-5">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-3 w-72" />
      </div>
    </div>
  );
}

export function UniversityCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-border bg-surface">
      <Skeleton className="h-44 w-full rounded-none" />
      <div className="flex flex-col gap-3 p-5">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-6 w-24 rounded-pill" />
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-8 w-40" />
      </div>
    </div>
  );
}

export function CardsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, index) => (
        <UniversityCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function HomeSkeleton() {
  return (
    <div className="mx-auto flex max-w-[1312px] flex-col gap-8 px-4 py-8 sm:px-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <FilterPanelSkeleton />
        <FeaturedPanelSkeleton />
      </div>
      <CardsSkeleton />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function ResultsSkeleton() {
  return (
    <div className="mx-auto grid max-w-[1312px] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[320px_minmax(0,1fr)]">
      <FilterPanelSkeleton />
      <div className="flex flex-col gap-6">
        <Skeleton className="h-6 w-40" />
        <div className="flex flex-col gap-6">
          {Array.from({ length: 3 }, (_, index) => (
            <div
              key={index}
              className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 sm:flex-row"
            >
              <Skeleton className="h-40 w-full rounded-lg sm:w-56" />
              <div className="flex flex-1 flex-col gap-3">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-6 w-24 rounded-pill" />
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UniversitySkeleton() {
  return (
    <div className="mx-auto flex max-w-[1312px] flex-col gap-8 px-4 py-8 sm:px-6">
      <Skeleton className="h-4 w-64" />
      <Skeleton className="h-72 w-full rounded-xl" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-9 w-96" />
        <Skeleton className="h-4 w-64" />
        <div className="flex flex-wrap gap-4">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-36" />
        </div>
      </div>
      <Skeleton className="h-12 w-full rounded-lg" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
        <Skeleton className="h-56 w-full" />
      </div>
    </div>
  );
}

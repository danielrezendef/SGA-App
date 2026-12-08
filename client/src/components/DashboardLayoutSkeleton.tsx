import { Skeleton } from './ui/skeleton';

export function DashboardLayoutSkeleton() {
  return (
    <div className="app-backdrop flex min-h-screen gap-3 p-3">
      {/* Sidebar skeleton */}
      <div className="surface-soft relative hidden w-[272px] shrink-0 flex-col gap-6 rounded-[1.75rem] p-4 md:flex">
        <div className="flex items-center gap-3 px-1">
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-2 w-28" />
          </div>
        </div>

        <div className="space-y-2 px-1">
          <Skeleton className="h-2 w-12" />
          <Skeleton className="h-11 w-full rounded-full" />
          <Skeleton className="h-11 w-full rounded-full" />
          <Skeleton className="h-11 w-full rounded-full" />
          <Skeleton className="h-11 w-full rounded-full" />
        </div>

        <div className="absolute bottom-4 left-4 right-4">
          <Skeleton className="h-14 w-full rounded-[1.25rem]" />
        </div>
      </div>

      {/* Main content skeleton */}
      <div className="flex-1 space-y-5 p-2 sm:p-5">
        <Skeleton className="h-3 w-56 rounded-full" />
        <Skeleton className="h-14 w-72 rounded-2xl" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-40 rounded-[1.75rem]" />
          <Skeleton className="h-40 rounded-[1.75rem]" />
          <Skeleton className="h-40 rounded-[1.75rem]" />
          <Skeleton className="h-40 rounded-[1.75rem]" />
        </div>
        <Skeleton className="h-72 rounded-[1.75rem]" />
      </div>
    </div>
  );
}

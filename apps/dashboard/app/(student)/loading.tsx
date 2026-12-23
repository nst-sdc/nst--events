export default function StudentLoading() {
  return (
    <div
      className="flex min-h-[50vh] w-full items-center justify-center p-8"
      role="status"
      aria-live="polite"
    >
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0057FF]" />
      <span className="sr-only">Loading page...</span>
    </div>
  );
}

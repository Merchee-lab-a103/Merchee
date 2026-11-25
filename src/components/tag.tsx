import { XIcon } from "lucide-react";

/** Tag pilihan, bisa dengan tombol hapus. */
export function Tag({
  children,
  onRemove,
}: {
  children: string;
  onRemove?: () => void;
}) {
  return (
    <span className="bg-accent text-accent-foreground text-body-sm inline-flex h-8.75 items-center gap-1.5 rounded-full px-3.5 font-bold">
      {children}
      {onRemove && (
        <button
          type="button"
          aria-label={`Hapus ${children}`}
          onClick={onRemove}
        >
          <XIcon className="size-3" strokeWidth={3} />
        </button>
      )}
    </span>
  );
}

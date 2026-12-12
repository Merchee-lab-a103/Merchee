import type { ReactNode } from "react";

/** Baris ringkas di daftar; klik untuk mengedit. `disabled` = hanya bisa dilihat. */
export function ItemRow({
  thumb,
  title,
  subtitle,
  value,
  onEdit,
  disabled = false,
}: {
  thumb?: ReactNode;
  title: string;
  /** Beberapa baris = tiap baris tampil sendiri, mis. satu jenis varian per baris. */
  subtitle: string | string[];
  value: string;
  onEdit: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onEdit}
      disabled={disabled}
      className="group/row bg-card flex w-full items-center gap-4 rounded-lg border px-4 py-3.5 text-left shadow-[0_4px_6px_rgb(30_68_199/0.04)] disabled:cursor-default md:px-4.75"
    >
      {thumb}
      <span className="min-w-0 flex-1">
        <span className="text-body-lg block font-extrabold">{title}</span>
        {(Array.isArray(subtitle) ? subtitle : [subtitle]).map((line) => (
          <span
            key={line}
            className="text-label text-muted-foreground block truncate"
          >
            {line}
          </span>
        ))}
      </span>
      <span className="text-body-lg md:text-h6 font-extrabold">{value}</span>
      <span className="border-input text-body-sm hidden h-11 items-center rounded-full border px-4.25 font-bold group-disabled/row:opacity-50 md:inline-flex">
        Edit
      </span>
    </button>
  );
}

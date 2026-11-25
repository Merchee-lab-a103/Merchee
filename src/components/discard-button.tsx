import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Tombol × untuk membatalkan kartu baru. Induknya perlu `relative`. */
export function DiscardButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label="Batal"
      title="Batal"
      onClick={onClick}
      className="text-foreground-secondary bg-muted absolute top-2 right-2"
    >
      <XIcon />
    </Button>
  );
}

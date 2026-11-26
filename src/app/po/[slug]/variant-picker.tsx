import { Button } from "@/components/ui/button";
import { isSizeVariant, type VariantGroup } from "@/lib/buyer-variants";
import { cn } from "@/lib/utils";

export type PickerVariant = VariantGroup & { id: string };

export function VariantPicker({
  product,
  group,
  selected,
  onChange,
  showProductName,
  original,
}: {
  product: { name: string; variants: PickerVariant[] };
  group: string;
  selected: Record<string, string>;
  onChange: (typeName: string, value: string) => void;
  showProductName?: boolean;
  original?: Record<string, string>;
}) {
  return product.variants.map(({ id, typeName, options }) => {
    const previous = original?.[typeName];

    return (
      <fieldset key={id} className="min-w-0 space-y-1.5">
        <legend className="text-body-sm font-extrabold">
          {typeName}{" "}
          <span className={showProductName ? undefined : "sr-only"}>
            {product.name}
          </span>
          {previous && (
            <span className="text-foreground-secondary font-normal">
              · sekarang {previous}
            </span>
          )}
        </legend>
        <div className="flex flex-wrap gap-2">
          {options.map((option) => {
            const checked =
              Object.hasOwn(selected, typeName) &&
              selected[typeName] === option;
            return (
              <label key={option} className="min-w-11 flex-1">
                <input
                  type="radio"
                  name={`${group}-${id}`}
                  value={option}
                  checked={checked}
                  onChange={() => onChange(typeName, option)}
                  className="peer sr-only"
                />
                <span
                  className={cn(
                    "border-input bg-card text-body-sm peer-checked:bg-primary peer-checked:border-primary peer-checked:text-primary-foreground peer-checked:shadow-button peer-focus-visible:ring-ring flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-1.5 py-1.5 text-center font-extrabold wrap-anywhere peer-focus-visible:ring-4",
                    !checked &&
                      previous === option &&
                      "border-foreground border-dashed",
                  )}
                >
                  {option}
                </span>
              </label>
            );
          })}
        </div>
        {isSizeVariant(typeName) && (
          <div>
            <Button
              size="md"
              variant="ghost"
              disabled
              className="text-primary min-h-11 justify-start px-0"
              title="Tabel ukuran belum tersedia"
            >
              Lihat tabel ukuran
            </Button>
            {original && (
              <p className="text-caption text-muted-foreground">
                Tabel ukuran belum tersedia.
              </p>
            )}
          </div>
        )}
      </fieldset>
    );
  });
}

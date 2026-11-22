import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "border-input bg-card text-body-lg text-foreground focus-visible:border-primary focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:text-destructive aria-invalid:focus-visible:ring-destructive-tint disabled:bg-muted file:text-body-sm file:text-foreground placeholder:text-muted-foreground h-12 w-full min-w-0 rounded-md border px-3.5 font-semibold transition-[color,box-shadow,border-color] outline-none file:inline-flex file:h-8 file:border-0 file:bg-transparent file:font-semibold placeholder:font-normal focus-visible:ring-4 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-2",
        className,
      )}
      {...props}
    />
  );
}

export { Input };

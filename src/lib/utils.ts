import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [
        {
          text: [
            "display",
            "page",
            "h1",
            "h1-mobile",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
            "title-lg",
            "title",
            "body-lg",
            "body",
            "body-sm",
            "label",
            "caption",
            "tiny",
          ],
        },
      ],
      shadow: [
        {
          shadow: [
            "card",
            "card-raised",
            "form",
            "button",
            "dialog",
            "sheet",
          ],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
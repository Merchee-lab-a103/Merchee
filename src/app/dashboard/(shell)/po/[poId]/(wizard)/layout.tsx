import type { ReactNode } from "react";

import { WizardHeader } from "./wizard-header";

export default function WizardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3.5 pb-24 md:gap-5.5 md:pb-0">
      <WizardHeader />
      {children}
    </div>
  );
}

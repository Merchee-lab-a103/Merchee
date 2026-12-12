"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { recoverSession } from "./recover-session-action";

export function RecoverSession({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<"pending" | "failed" | "ready">(
    "pending",
  );
  const started = useRef(false);
  const recover = useCallback(async () => {
    const recovered = await recoverSession().catch(() => false);
    setStatus(recovered ? "ready" : "failed");
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void recover();
  }, [recover]);

  if (status === "ready") return children;
  if (status === "pending") return <p role="status">Memeriksa sesi…</p>;
  return (
    <div className="grid gap-3">
      <p role="alert">Sesi belum bisa diperiksa. Coba lagi.</p>
      <Button
        onClick={() => {
          setStatus("pending");
          void recover();
        }}
      >
        Coba lagi
      </Button>
    </div>
  );
}

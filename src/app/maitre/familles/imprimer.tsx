"use client";

import { Icon } from "@/components/icon";

export function Imprimer({ className }: { className?: string }) {
  return (
    <button type="button" className={`btn btn-primary ${className ?? ""}`} onClick={() => window.print()}>
      <Icon name="printer" /> Imprimer
    </button>
  );
}

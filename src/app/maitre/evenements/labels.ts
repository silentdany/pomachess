import type { EventRow } from "@/lib/events";

export const STATUS_LABEL: Record<EventRow["status"], string> = {
  planned: "Prévu",
  running: "En cours",
  finished: "Fini",
  cancelled: "Annulé",
};

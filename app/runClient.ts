import { MAX_INPUT_BATCH, RULES_VERSION } from "./gamePhysics";
import type { RunAck, RunTicket } from "./runContract";

export type SaveStatus = "saving" | "saved" | "error" | "practice";

export async function requestRun(name: string): Promise<RunTicket> {
  const response = await fetch("/api/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error("Percobaan berperingkat tidak tersedia.");
  const ticket: RunTicket = await response.json();
  if (ticket.rulesVersion !== RULES_VERSION) throw new Error("Versi permainan berbeda.");
  return ticket;
}

export function createRunUpload(runId: string, setStatus: (status: SaveStatus) => void) {
  const pending: number[] = [];
  let nextTick = 0;
  let nextAttemptSize = MAX_INPUT_BATCH;
  let finished = false;
  let uploading = false;
  let stopped = false;
  let request: AbortController | undefined;

  async function flush() {
    if (stopped || uploading || pending.length === 0) return;
    uploading = true;
    if (finished) setStatus("saving");

    try {
      while (!stopped && (pending.length >= MAX_INPUT_BATCH || (finished && pending.length > 0))) {
        const inputs = pending.slice(0, MAX_INPUT_BATCH);
        const controller = new AbortController();
        request = controller;
        const timeout = window.setTimeout(() => controller.abort(), 9000);

        let ack: RunAck;
        try {
          const response = await fetch("/api/runs/" + runId, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ startTick: nextTick, inputs }),
            signal: controller.signal,
          });
          if (!response.ok) throw new Error("Pengiriman hasil gagal.");
          ack = await response.json();
        } finally {
          window.clearTimeout(timeout);
        }

        if (stopped) return;
        const finalBatch = finished && inputs.length === pending.length;
        if (ack.nextTick !== nextTick + inputs.length || Boolean(ack.result) !== finalBatch) {
          throw new Error("Hasil verifikasi tidak sesuai.");
        }

        nextTick = ack.nextTick;
        pending.splice(0, inputs.length);
        nextAttemptSize = MAX_INPUT_BATCH;
        if (ack.result) setStatus("saved");
      }
    } catch {
      nextAttemptSize = pending.length + MAX_INPUT_BATCH;
      if (finished && !stopped) setStatus("error");
    } finally {
      request = undefined;
      uploading = false;
    }
  }

  return {
    record(input: number, isLastStep: boolean) {
      if (stopped) return;
      pending.push(input);
      finished = isLastStep;
      if (finished || pending.length >= nextAttemptSize) void flush();
    },
    retry: flush,
    stop() {
      stopped = true;
      request?.abort();
      pending.length = 0;
    },
  };
}

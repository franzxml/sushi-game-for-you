export type Result = {
  heightM: number;
  timeToPeakMs: number;
  durationMs: number;
};

export type RunTicket = {
  runId: string;
  seed: number;
  rulesVersion: number;
};

export type RunAck = {
  nextTick: number;
  result?: Result;
};

export type LeaderboardEntry = {
  rank: number;
  name: string;
  heightM: number;
  timeToPeakMs: number;
};

export const NAME_ERROR =
  "Gunakan 2–24 karakter berupa huruf, angka, spasi, tanda hubung, atau garis bawah.";

export function validateName(input: unknown) {
  if (typeof input !== "string") return null;
  const name = input.normalize("NFC").trim().replace(/ +/g, " ");
  const length = [...name].length;
  if (length < 2 || length > 24 || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]*$/u.test(name)) {
    return null;
  }
  return { name, key: name.toLowerCase().normalize("NFC") };
}

const wholeNumber = new Intl.NumberFormat("id-ID");

export function formatHeight(value: number) {
  return wholeNumber.format(value);
}

export function formatTime(ms: number, showMilliseconds = false) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const clock = String(minutes).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
  return showMilliseconds ? clock + "," + String(ms % 1000).padStart(3, "0") : clock;
}

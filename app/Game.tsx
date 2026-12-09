"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Gameplay } from "./Gameplay";
import { PlayerLogo } from "./PlayerLogo";
import { createRunUpload, requestRun } from "./runClient";
import type { SaveStatus } from "./runClient";
import {
  formatHeight,
  formatTime,
  NAME_ERROR,
  validateName,
  type LeaderboardEntry,
  type Result,
} from "./runContract";

type Screen = "start" | "playing" | "result" | "leaderboard";
type Attempt = { name: string; seed: number; practice: boolean };
type BoardState =
  | { state: "loading" }
  | { state: "error" }
  | { state: "ready"; entries: LeaderboardEntry[] };

function SushiMoon() {
  return (
    <div className="hero-art" aria-hidden="true">
      <span className="art-star star-one" />
      <span className="art-star star-two" />
      <span className="art-star star-three" />
      <span className="art-star star-four" />
      <span className="moon-orbit" />
      <div className="maki-moon">
        <div className="maki-body" />
        <div className="maki-nori">
          <div className="maki-rice">
            <span className="grain grain-one" />
            <span className="grain grain-two" />
            <span className="grain grain-three" />
            <span className="grain grain-four" />
            <span className="grain grain-five" />
            <span className="grain grain-six" />
            <span className="maki-filling" />
          </div>
        </div>
      </div>
      <span className="moon-orbit orbit-front" />
      <span className="sushi-pixel art-nigiri nigiri-one" />
      <span className="sushi-pixel art-nigiri nigiri-two" />
    </div>
  );
}

function Instructions() {
  return (
    <div className="start-controls" aria-label="Cara bermain">
      <div><span className="key-pair"><kbd>A</kbd><kbd>D</kbd></span><span>Gerak</span></div>
      <div><span className="key-pair"><kbd>W</kbd><kbd>Space</kbd></span><span>Lompat</span></div>
      <div><span className="key-pair"><kbd>S</kbd></span><span>Turun cepat</span></div>
    </div>
  );
}

function Leaderboard({ refreshAfterSave }: { refreshAfterSave?: boolean }) {
  const [board, setBoard] = useState<BoardState>({ state: "loading" });
  const [requestCount, setRequestCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setBoard({ state: "error" });
    }, 9000);

    async function load() {
      try {
        const response = await fetch("/api/leaderboard", { signal: controller.signal });
        if (!response.ok) throw new Error("Papan peringkat tidak tersedia.");
        const { entries }: { entries: LeaderboardEntry[] } = await response.json();
        if (!controller.signal.aborted) setBoard({ state: "ready", entries });
      } catch {
        if (!controller.signal.aborted) setBoard({ state: "error" });
      } finally {
        window.clearTimeout(timeout);
      }
    }

    void load();
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [requestCount, refreshAfterSave]);

  if (board.state === "loading") return <p className="board-message" role="status">Memuat peringkat…</p>;
  if (board.state === "error") {
    return (
      <div className="board-message">
        <p role="status">Papan peringkat sedang tidak tersedia.</p>
        <button className="text-button" type="button" onClick={() => {
          setBoard({ state: "loading" });
          setRequestCount((count) => count + 1);
        }}>
          Muat ulang peringkat
        </button>
      </div>
    );
  }

  if (board.entries.length === 0) return <p className="board-message">Belum ada skor. Jadilah yang pertama!</p>;

  return (
    <table className="ranking-table" aria-label="Sepuluh peringkat terbaik">
      <thead>
        <tr><th scope="col">Pos.</th><th scope="col">Nama</th><th scope="col">Tinggi</th><th scope="col">Waktu capai</th></tr>
      </thead>
      <tbody>
        {board.entries.map(({ rank, name, heightM, timeToPeakMs }) => (
          <tr key={rank}>
            <td><span className="rank-number">{rank}</span></td>
            <th scope="row">{name}</th>
            <td>{formatHeight(heightM)} m</td>
            <td>{formatTime(timeToPeakMs, true)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Game({ leaderboardEnabled }: { leaderboardEnabled: boolean }) {
  const [screen, setScreen] = useState<Screen>("start");
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState("");
  const [launchError, setLaunchError] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("practice");
  const uploader = useRef<ReturnType<typeof createRunUpload> | null>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const boardTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (screen === "result") resultTitle.current?.focus();
    if (screen === "leaderboard") boardTitle.current?.focus();
  }, [screen]);

  useEffect(() => () => uploader.current?.stop(), []);

  async function start(practice = false) {
    const unranked = practice || !leaderboardEnabled;
    const player = validateName(name);
    if (!unranked && !player) {
      setNameError(NAME_ERROR);
      return;
    }

    setNameError("");
    setLaunchError(false);
    setLaunching(true);
    try {
      const playerName = player?.name ?? "Pemain";
      const ticket = !unranked && player ? await requestRun(player.name) : null;
      const seed = ticket?.seed ?? globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
      uploader.current?.stop();
      uploader.current = ticket ? createRunUpload(ticket.runId, setSaveStatus) : null;
      setAttempt({ seed, name: playerName, practice: unranked });
      if (player) setName(player.name);
      setResult(null);
      setSaveStatus(ticket ? "saving" : "practice");
      setScreen("playing");
    } catch {
      setLaunchError(true);
    } finally {
      setLaunching(false);
    }
  }

  function submitName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void start();
  }

  const recordStep = useCallback((input: number, finished: boolean) => {
    uploader.current?.record(input, finished);
  }, []);

  const finish = useCallback((finishedRun: Result) => {
    setResult(finishedRun);
    setScreen("result");
  }, []);

  function returnToStart(changeName = false) {
    uploader.current?.stop();
    uploader.current = null;
    if (changeName) setName("");
    setLaunchError(false);
    setNameError("");
    setScreen("start");
  }

  const practiceOption = leaderboardEnabled && (screen === "start" || launchError) && (
    <div className="practice-option">
      {launchError && <p role="status">Papan peringkat belum bisa dihubungi.</p>}
      <button className="text-button" type="button" onClick={() => void start(true)} disabled={launching}>
        Main Tanpa Peringkat
      </button>
    </div>
  );

  return (
    <main className="game-shell" data-screen={screen}>
      {screen === "playing" && attempt ? (
        <Gameplay
          name={attempt.name}
          seed={attempt.seed}
          practice={attempt.practice}
          onExit={() => returnToStart()}
          onStep={recordStep}
          onFinish={finish}
        />
      ) : screen === "result" && result && attempt ? (
        <section className={attempt.practice ? "menu-page result-screen practice-result" : "menu-page result-screen"} aria-labelledby="result-title">
          <div className="result-card">
            <div className="result-illustration" aria-hidden="true">
              <div className="sushi-pixel result-nigiri" />
              <PlayerLogo className="result-logo" alt="" />
            </div>
            <h1 id="result-title" ref={resultTitle} tabIndex={-1}>Nyawa habis</h1>
            <p className="result-name">{attempt.name}</p>
            <dl className="result-stats">
              <div><dt>Tinggi terbaik</dt><dd>{formatHeight(result.heightM)} <small>m</small></dd></div>
              <div><dt>Waktu capai</dt><dd>{formatTime(result.timeToPeakMs, true)}</dd></div>
              <div><dt>Durasi main</dt><dd>{formatTime(result.durationMs)}</dd></div>
            </dl>
            <div className="result-feedback">
              <p role="status">
                {saveStatus === "saving" && "Memverifikasi hasil…"}
                {saveStatus === "saved" && "Hasil sudah tercatat."}
                {saveStatus === "error" && "Belum tersimpan."}
                {saveStatus === "practice" && "Hasil latihan."}
              </p>
              {saveStatus === "error" && (
                <button className="text-button" type="button" onClick={() => void uploader.current?.retry()}>
                  Coba Lagi
                </button>
              )}
            </div>
            <div className="result-actions">
              <button
                className="button primary-button"
                type="button"
                disabled={launching || saveStatus === "saving"}
                onClick={() => void start(attempt.practice)}
              >
                {launching ? "Menyiapkan…" : "Main Lagi"} <span aria-hidden="true">↻</span>
              </button>
              <button
                className="button secondary-button"
                type="button"
                disabled={launching || saveStatus === "saving"}
                onClick={() => returnToStart(leaderboardEnabled)}
              >
                {leaderboardEnabled ? "Ganti Nama" : "Ke Menu"}
              </button>
            </div>
            {practiceOption}
          </div>
          {!attempt.practice && (
            <aside className="board-card" aria-labelledby="result-board-title">
              <h2 id="result-board-title">Papan Peringkat</h2>
              <Leaderboard refreshAfterSave={saveStatus === "saved"} />
            </aside>
          )}
        </section>
      ) : screen === "leaderboard" ? (
        <section className="menu-page standalone-board" aria-labelledby="standalone-board-title">
          <button className="button secondary-button" type="button" onClick={() => returnToStart()}>
            <span aria-hidden="true">←</span> Kembali
          </button>
          <div className="board-card">
            <h1 id="standalone-board-title" ref={boardTitle} tabIndex={-1}>Papan Peringkat</h1>
            <p className="board-intro">Tinggi terbaik menentukan urutan. Waktu tercepat menentukan hasil seri.</p>
            <Leaderboard />
          </div>
        </section>
      ) : (
        <section className="menu-page start-screen" aria-labelledby="game-title">
          <header className="start-header">
            <PlayerLogo className="brand-logo" />
            {leaderboardEnabled && (
              <button
                className="button secondary-button board-link"
                type="button"
                onClick={() => setScreen("leaderboard")}
                disabled={launching}
              >
                <span aria-hidden="true" className="podium-icon"><i /><i /><i /></span>
                Papan Peringkat
              </button>
            )}
          </header>

          <div className="start-grid">
            <div className="start-copy">
              <h1 id="game-title">Sushi Game <span>for You</span></h1>
              <p className="start-intro">
                Daki setinggi mungkin. Ambil sushi untuk melompat lebih tinggi dan hindari duri.
                Geser dari jalur kuning sebelum cabai jatuh.
              </p>

              <form className="launch-form" onSubmit={submitName} noValidate>
                {leaderboardEnabled && <label htmlFor="player-name">Nama panggilan</label>}
                <div className="launch-fields">
                  {leaderboardEnabled && (
                    <input
                      autoComplete="off"
                      id="player-name"
                      name="name"
                      type="text"
                      spellCheck={false}
                      required
                      maxLength={48}
                      placeholder="Contoh: Nori"
                      value={name}
                      aria-invalid={Boolean(nameError)}
                      aria-describedby={nameError ? "name-error name-hint" : "name-hint"}
                      onChange={(event) => {
                        setName(event.target.value);
                        setNameError("");
                      }}
                    />
                  )}
                  <button className="button primary-button" type="submit" disabled={launching}>
                    {launching ? "Menyiapkan…" : "Mulai Mendaki"} <span aria-hidden="true">▶</span>
                  </button>
                </div>
                {leaderboardEnabled && <p id="name-hint" className="name-hint">Nama tampil di papan peringkat.</p>}
                {nameError && <p id="name-error" role="alert" className="form-error">{nameError}</p>}
                {practiceOption}
              </form>
            </div>
            <SushiMoon />
          </div>
          <Instructions />
        </section>
      )}
    </main>
  );
}

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { PlayerLogo } from "./PlayerLogo";
import {
  CHILI_SIZE,
  createRunState,
  getRunResult,
  getSpikePhase,
  getVisibleRows,
  INPUT,
  PLAYER,
  STARTING_LIVES,
  stepRun,
  ticksToMs,
  TICKS_PER_SECOND,
  VIEWPORT,
} from "./gamePhysics";
import { formatHeight, formatTime } from "./runContract";
import type { Result } from "./runContract";

type Action = keyof typeof INPUT;
type Props = {
  name: string;
  seed: number;
  practice: boolean;
  onExit: () => void;
  onStep: (input: number, finished: boolean) => void;
  onFinish: (result: Result) => void;
};

const FRAME_MS = 1000 / TICKS_PER_SECOND;
const KEY_ACTIONS = new Map<string, Action>([
  ["KeyA", "left"],
  ["KeyD", "right"],
  ["KeyS", "down"],
  ["KeyW", "jump"],
  ["Space", "jump"],
]);
const CONTROLS = [
  { action: "left", label: "Kiri", ariaLabel: "Bergerak ke kiri", symbol: "◀", keys: "A" },
  { action: "down", label: "Turun", ariaLabel: "Turun cepat", symbol: "▼", keys: "S" },
  { action: "right", label: "Kanan", ariaLabel: "Bergerak ke kanan", symbol: "▶", keys: "D" },
  { action: "jump", label: "Lompat", ariaLabel: "Lompat", symbol: "▲", keys: "W / Space" },
] as const;

function position(rect: { x: number; y: number; width: number; height: number }, camera: number): CSSProperties {
  return {
    left: `${(rect.x / VIEWPORT.width) * 100}%`,
    top: `${((rect.y - camera) / VIEWPORT.height) * 100}%`,
    width: `${(rect.width / VIEWPORT.width) * 100}%`,
    height: `${(rect.height / VIEWPORT.height) * 100}%`,
  };
}

export function Gameplay({ name, seed, practice, onExit, onStep, onFinish }: Props) {
  const [frame, setFrame] = useState(() => createRunState(seed));
  const [pressedActions, setPressedActions] = useState<Set<Action>>(() => new Set());
  const frameRef = useRef(frame);
  const sectionRef = useRef<HTMLElement>(null);
  const keysRef = useRef(new Set<string>());
  const blockedKeysRef = useRef(new Set<string>());
  const pointersRef = useRef(new Map<number, Action>());
  const focusedControlsRef = useRef(new Set<Action>());
  const jumpRequested = useRef(false);

  const visibleRows = useMemo(() => getVisibleRows(seed, frame.cameraY), [seed, frame.cameraY]);

  function showPressedControls() {
    setPressedActions(new Set([...pointersRef.current.values(), ...focusedControlsRef.current]));
  }

  function pressPointer(action: Action, event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, action);
    if (action === "jump") jumpRequested.current = true;
    showPressedControls();
  }

  function releasePointer(event: ReactPointerEvent<HTMLButtonElement>) {
    pointersRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    showPressedControls();
  }

  useEffect(() => {
    let previousTime: number | null = null;
    let accumulator = 0;
    let frameRequest = 0;

    function clearInput(blockHeld: boolean) {
      if (blockHeld) {
        keysRef.current.forEach((key) => blockedKeysRef.current.add(key));
      } else {
        blockedKeysRef.current.clear();
      }
      keysRef.current.clear();
      pointersRef.current.clear();
      focusedControlsRef.current.clear();
      jumpRequested.current = false;
    }

    function keyDown(event: KeyboardEvent) {
      const action = KEY_ACTIONS.get(event.code);
      if (
        !action ||
        (event.code === "Space" && event.target instanceof HTMLButtonElement)
      ) return;

      event.preventDefault();
      if (blockedKeysRef.current.has(event.code)) return;
      if (event.repeat && !keysRef.current.has(event.code)) return;
      keysRef.current.add(event.code);
      if (action === "jump" && !event.repeat) jumpRequested.current = true;
    }

    function keyUp(event: KeyboardEvent) {
      if (!KEY_ACTIONS.has(event.code)) return;
      keysRef.current.delete(event.code);
      blockedKeysRef.current.delete(event.code);
    }

    function releaseInput() {
      clearInput(false);
      setPressedActions(new Set());
    }

    function onVisibilityChange() {
      releaseInput();
      previousTime = null;
      accumulator = 0;
    }

    function readInput() {
      let input: number = jumpRequested.current ? INPUT.jump : 0;
      for (const key of keysRef.current) {
        const action = KEY_ACTIONS.get(key);
        if (action && action !== "jump") input |= INPUT[action];
      }
      for (const action of pointersRef.current.values()) {
        if (action !== "jump") input |= INPUT[action];
      }
      for (const action of focusedControlsRef.current) {
        if (action !== "jump") input |= INPUT[action];
      }
      jumpRequested.current = false;
      return input;
    }

    function animate(time: number) {
      if (!document.hidden) {
        if (previousTime !== null) accumulator += Math.min(100, time - previousTime);
        previousTime = time;

        let current = frameRef.current;
        while (accumulator >= FRAME_MS) {
          accumulator -= FRAME_MS;
          const input = readInput();
          const next = stepRun(current, input);
          onStep(input, next.lives === 0);

          if (next.lives === 0) {
            clearInput(false);
            onFinish(getRunResult(next));
            return;
          }
          const respawned = next.respawns !== current.respawns;
          current = next;
          if (respawned) {
            clearInput(true);
            setPressedActions(new Set());
            accumulator = 0;
          }
        }

        if (current !== frameRef.current) {
          frameRef.current = current;
          setFrame(current);
        }
      }
      frameRequest = window.requestAnimationFrame(animate);
    }

    sectionRef.current?.focus({ preventScroll: true });
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", releaseInput);
    document.addEventListener("visibilitychange", onVisibilityChange);
    frameRequest = window.requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", releaseInput);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.cancelAnimationFrame(frameRequest);
      clearInput(false);
    };
  }, [onFinish, onStep]);

  const playerRect = { x: frame.player.x, y: frame.player.y, width: PLAYER.width, height: PLAYER.height };
  const chili = frame.chili;

  return (
    <section ref={sectionRef} tabIndex={-1} className="gameplay-screen" aria-label="Arena pendakian sushi">
      <header className="game-hud">
        <div className="hud-player">
          <PlayerLogo className="hud-logo" alt="" />
          <div>
            <strong>{name}</strong>
            {practice && <span>Mode latihan</span>}
          </div>
        </div>
        <dl className="hud-stats">
          <div><dt>Tinggi terbaik</dt><dd>{formatHeight(frame.heightM)} <small>m</small></dd></div>
          <div><dt>Waktu</dt><dd>{formatTime(ticksToMs(frame.tick))}</dd></div>
          <div className="hud-life">
            <dt>Nyawa</dt>
            <dd aria-label={`${frame.lives} dari ${STARTING_LIVES} nyawa`}>
              {Array.from({ length: STARTING_LIVES }, (_, index) => (
                <span className="pixel-heart" data-empty={index >= frame.lives} key={index} aria-hidden="true" />
              ))}
            </dd>
          </div>
        </dl>
        <button className="button secondary-button exit-button" type="button" onClick={onExit}>Keluar</button>
      </header>

      <div className="level-viewport">
        <div className="level-stage" aria-hidden="true">
          {visibleRows.map((row) => (
            <div key={row.index}>
              <div
                className={row.index === 0 ? "level-platform launch-tray" : "level-platform"}
                style={position(row, frame.cameraY)}
              />
              {row.sushi && !frame.collectedRows.includes(row.index) && (
                <div className="arena-sushi sushi-pixel" style={position(row.sushi, frame.cameraY)} />
              )}
              {row.spikes && (
                <div
                  className="arena-spikes"
                  data-phase={getSpikePhase(row.spikes, frame.tick)}
                  style={position(row.spikes, frame.cameraY)}
                >
                  <span /><span /><span />
                </div>
              )}
            </div>
          ))}
          {chili?.phase === "warning" && (
            <div
              className="arena-chili-warning"
              style={position({ x: chili.x, y: frame.cameraY, width: CHILI_SIZE, height: VIEWPORT.height }, frame.cameraY)}
            />
          )}
          {chili?.phase === "falling" && (
            <div className="arena-chili" style={position(chili, frame.cameraY)} />
          )}
          <div
            className="level-player"
            data-invulnerable={frame.tick < frame.invulnerableUntil}
            style={position(playerRect, frame.cameraY)}
          >
            <PlayerLogo className="player-sprite" alt="" />
          </div>
        </div>
      </div>

      <div className="touch-controls" role="group" aria-label="Kontrol sentuh">
        {CONTROLS.map(({ action, label, ariaLabel, symbol, keys }) => (
          <button
            className={`touch-control ${action === "jump" ? "jump-button" : ""}`}
            key={action}
            type="button"
            aria-label={ariaLabel}
            aria-pressed={pressedActions.has(action)}
            onContextMenu={(event) => event.preventDefault()}
            onPointerDown={(event) => pressPointer(action, event)}
            onPointerUp={releasePointer}
            onPointerCancel={releasePointer}
            onLostPointerCapture={releasePointer}
            onKeyDown={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              event.preventDefault();
              focusedControlsRef.current.add(action);
              if (action === "jump" && !event.repeat) jumpRequested.current = true;
              showPressedControls();
            }}
            onKeyUp={(event) => {
              if (event.key !== " " && event.key !== "Enter") return;
              focusedControlsRef.current.delete(action);
              showPressedControls();
            }}
            onBlur={() => {
              focusedControlsRef.current.delete(action);
              showPressedControls();
            }}
            onClick={(event) => {
              if (action === "jump" && event.detail === 0) jumpRequested.current = true;
            }}
          >
            <span aria-hidden="true" className="control-symbol">{symbol}</span>
            <span>{label}</span>
            <kbd aria-hidden="true">{keys}</kbd>
          </button>
        ))}
      </div>
    </section>
  );
}

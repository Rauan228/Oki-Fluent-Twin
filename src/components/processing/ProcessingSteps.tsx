"use client";

import { useEffect, useRef, useState } from "react";
import s from "./scene.module.css";

// Список этапов обработки: ждёт / идёт (кольцо крутится, под ним подсказка) / готово (галочка с прыжком).

export type StepState = "todo" | "active" | "done" | "skip" | "fail";

export interface StepView {
  id: string;
  label: string;
  state: StepState;
  /** Подсказки под строкой — сменяют друг друга, пока этап идёт. */
  hints?: string[];
}

export function ProcessingSteps({ steps, finished }: { steps: StepView[]; finished: boolean }) {
  return (
    <div className="card relative px-5 py-2.5" data-testid="processing-steps">
      <ol>
        {steps.map((st, i) => (
          <li
            key={st.id}
            data-step={st.id}
            data-state={st.state}
            className={`flex items-center gap-4 py-3 ${i ? "border-t-2 border-line" : ""}`}
          >
            <StepIcon state={st.state} />
            <div className="min-w-0 flex-1">
              <p
                className={`text-[20px] font-extrabold leading-tight transition-colors duration-500 ${
                  st.state === "todo" || st.state === "skip" ? "text-ink/40" : "text-ink"
                }`}
              >
                {st.label}
              </p>
              {st.hints && st.hints.length > 0 && <Hint key={st.hints.join("|")} lines={st.hints} />}
            </div>
          </li>
        ))}
      </ol>
      <Progress states={steps.map((x) => x.state)} finished={finished} />
    </div>
  );
}

function StepIcon({ state }: { state: StepState }) {
  if (state === "done")
    return (
      <span className={`${s.ring} ${s.tick} bg-good text-white shadow-[0_3px_0_#22762f]`} data-state="done">
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path className={s.tickPath} d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
    );
  if (state === "active")
    return (
      <span className={s.ring} data-state="active">
        <svg viewBox="0 0 40 40" className={`${s.spin} relative size-10`} aria-hidden>
          <circle cx="20" cy="20" r="15.5" fill="#fff" stroke="#ffd9bd" strokeWidth="5" />
          <path d="M20 4.5a15.5 15.5 0 0 1 15.5 15.5" fill="none" stroke="var(--color-orange)" strokeWidth="5" strokeLinecap="round" />
        </svg>
      </span>
    );
  if (state === "fail")
    return (
      <span className={`${s.ring} bg-butter text-[22px] font-black text-mid`} data-state="fail">
        !
      </span>
    );
  if (state === "skip")
    return (
      <span className={`${s.ring} border-[5px] border-line text-ink/40`} data-state="skip">
        <span className="h-[4px] w-3 rounded-full bg-current" />
      </span>
    );
  return <span className={`${s.ring} border-[5px] border-line`} data-state="todo" />;
}

const HINT_MS = 2800;

function Hint({ lines }: { lines: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (lines.length < 2) return;
    const id = setInterval(() => setI((n) => (n + 1) % lines.length), HINT_MS);
    return () => clearInterval(id);
  }, [lines.length]);
  return (
    <p key={i} className={`${s.hint} mt-0.5 text-[14px] font-bold leading-snug text-ink-soft`} data-testid="processing-hint">
      {lines[i]}
    </p>
  );
}

// Доли этапов в полосе. Пока этап идёт, его доля «ползёт» к ~90 % и не доходит до конца, пока этап не закончится.
const WEIGHT = [0.5, 0.2, 0.3];
const TAU_MS = [5000, 900, 9000];

function Progress({ states, finished }: { states: StepState[]; finished: boolean }) {
  const [p, setP] = useState(0);
  const since = useRef<(number | undefined)[]>([]);
  const key = states.join();

  useEffect(() => {
    const now = performance.now();
    states.forEach((st, i) => {
      if (st === "active" && since.current[i] === undefined) since.current[i] = now;
    });
    const value = () => {
      const t = performance.now();
      return states.reduce((sum, st, i) => {
        if (st === "done" || st === "skip") return sum + WEIGHT[i];
        const from = since.current[i];
        if (from === undefined) return sum;
        return sum + WEIGHT[i] * 0.9 * (1 - Math.exp(-(t - from) / TAU_MS[i]));
      }, 0);
    };
    // Полоса никогда не едет назад.
    const step = () => setP((prev) => Math.max(prev, value()));
    step();
    if (finished || states.includes("fail")) return;
    const id = setInterval(step, 300);
    return () => clearInterval(id);
    // states читаются через key: новый массив на каждом рендере не должен перезапускать таймер.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, finished]);

  const pct = Math.max(6, Math.min(100, p * 100));
  return (
    <div
      className="mb-2 mt-2 h-3 overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      data-testid="processing-progress"
    >
      <div className={`${s.bar} relative h-full rounded-full`} data-done={finished || states.includes("fail") ? "" : undefined} style={{ width: `${pct}%` }} />
    </div>
  );
}

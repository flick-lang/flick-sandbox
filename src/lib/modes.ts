import type { Language } from "@codemirror/language";
import { asmLanguage, llvmIrLanguage } from "@/lib/editor";

export type Mode = "run" | "llvm-ir" | "asm";

/** What `flick --emit` produces for the listing. */
export interface Emit {
  kind: string;
  name: string;
  language: Language;
}

interface ModeInfo {
  menuLabel: string;
  buttonLabel: string;
  /** The button's label on phones, where the header has no room for the full one. */
  shortLabel: string;
  /** Shown in the terminal before the first run. */
  hint: string;
  /** Null when the program runs in the terminal instead. */
  emit: Emit | null;
}

export const MODES: Record<Mode, ModeInfo> = {
  run: {
    menuLabel: "Run program",
    buttonLabel: "Run",
    shortLabel: "Run",
    hint: "Press Run to compile and run your program",
    emit: null,
  },
  "llvm-ir": {
    menuLabel: "Show LLVM IR",
    buttonLabel: "Show IR",
    shortLabel: "IR",
    hint: "Press Show IR to see your program's LLVM IR",
    emit: { kind: "llvm-ir", name: "LLVM IR", language: llvmIrLanguage },
  },
  asm: {
    menuLabel: "Show assembly",
    buttonLabel: "Show asm",
    shortLabel: "Asm",
    hint: "Press Show asm to see your program's assembly",
    emit: { kind: "asm", name: "Assembly", language: asmLanguage },
  },
};

export type OptLevel = "0" | "1" | "2" | "3";

/** Each level flick accepts as -O<level>, with what it trades for. */
export const OPT_LEVELS: Record<OptLevel, string> = {
  "0": "None",
  "1": "Basic",
  "2": "Moderate",
  "3": "Aggressive",
};

/** The stored level, or O1 when there is none or flick doesn't accept it. */
export function parseOptLevel(value: string | null): OptLevel {
  return value !== null && Object.hasOwn(OPT_LEVELS, value)
    ? (value as OptLevel)
    : "1";
}

/** The stored mode, or run when there is none or it's no longer a mode. */
export function parseMode(value: string | null): Mode {
  return value !== null && Object.hasOwn(MODES, value)
    ? (value as Mode)
    : "run";
}

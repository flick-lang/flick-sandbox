/** localStorage key for the editor's code, restored on the next visit. */
export const CODE_KEY = "flick:code";
/** localStorage key for what Run does: run the program, or show its LLVM IR or assembly. */
export const MODE_KEY = "flick:mode";
/** localStorage key for the optimization level every run compiles with. */
export const OPT_LEVEL_KEY = "flick:opt-level";
/** localStorage key for setting if the welcome dialog has been shown. */
export const WELCOME_KEY = "flick:welcome-seen";

/** How long a sandbox lives after the latest run, shared by the API and the client. */
export const LIFETIME_MS = 120_000;

import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  HighlightStyle,
  type Language,
  StreamLanguage,
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { gas } from "@codemirror/legacy-modes/mode/gas";
import { EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";

const KEYWORDS = new Set([
  "pub",
  "fn",
  "extern",
  "if",
  "while",
  "else",
  "ret",
  "true",
  "false",
]);
const TYPES = new Set(["void", "bool"]);

const flickLanguage = StreamLanguage.define<{ depth: number }>({
  name: "flick",
  startState: () => ({ depth: 0 }),
  token(stream, state) {
    if (stream.eatSpace()) return null;
    if (stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    // Arbitrary-width integer types such as u8 and i11.
    if (stream.match(/^[iu][1-9]\d*\b/)) return "typeName";
    if (stream.match(/^[A-Za-z_$][\w$]*/)) {
      const word = stream.current();
      if (KEYWORDS.has(word)) return "keyword";
      return TYPES.has(word) ? "typeName" : "variableName";
    }
    if (stream.match(/^\d+/)) return "number";
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/)) return "string";
    if (stream.match(/^[=!<>+\-*/%]=?/)) return "operator";

    const char = stream.next();
    if (char === "{" || char === "(") state.depth++;
    else if (char === "}" || char === ")")
      state.depth = Math.max(0, state.depth - 1);
    return null;
  },
  indent(state, textAfter, context) {
    const closes = /^\s*[})]/.test(textAfter);
    return Math.max(0, state.depth - (closes ? 1 : 0)) * context.unit;
  },
  languageData: {
    commentTokens: { line: "//" },
    closeBrackets: { brackets: ["{", "(", '"', "'"] },
    indentOnInput: /^\s*[})]$/,
  },
});

// The words that structure a module, then the instructions.
const IR_KEYWORDS = new Set(
  `define declare global constant attributes type target datalayout triple source_filename
  ret br switch indirectbr invoke resume unreachable fneg add fadd sub fsub mul fmul udiv sdiv
  fdiv urem srem frem shl lshr ashr and or xor extractelement insertelement shufflevector
  extractvalue insertvalue alloca load store fence cmpxchg atomicrmw getelementptr trunc zext
  sext fptrunc fpext fptoui fptosi uitofp sitofp ptrtoint inttoptr bitcast addrspacecast icmp
  fcmp phi select call freeze`.split(/\s+/),
);
const IR_TYPES = new Set(["ptr", "void", "half", "float", "double", "label"]);
const IR_CONSTANTS = new Set(["true", "false", "null", "undef", "poison"]);

export const llvmIrLanguage = StreamLanguage.define({
  name: "llvm-ir",
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(";")) {
      stream.skipToEnd();
      return "comment";
    }
    // Labels start a line, such as entry: or 5:.
    if (stream.sol() && stream.match(/^[\w.$-]+:/)) return "labelName";
    if (stream.match(/^c?"[^"]*"/)) return "string";
    if (stream.match(/^@(?:[\w.$-]+|"[^"]*")/)) return "variableName.function";
    if (stream.match(/^%(?:[\w.$-]+|"[^"]*")/)) return "variableName.local";
    // Attribute groups such as #0, and metadata such as !llvm.module.flags.
    if (stream.match(/^[#!][\w.$-]*/)) return "modifier";
    if (stream.match(/^i\d+\b/)) return "typeName";
    if (stream.match(/^-?(?:0x[\da-fA-F]+|\d+(?:\.\d+)?(?:e[+-]?\d+)?)\b/))
      return "number";
    if (stream.match(/^[A-Za-z_][\w.]*/)) {
      const word = stream.current();
      if (IR_KEYWORDS.has(word)) return "keyword";
      if (IR_TYPES.has(word)) return "typeName";
      // Any other word is an attribute or flag, such as noundef or nsw.
      return IR_CONSTANTS.has(word) ? "atom" : "modifier";
    }
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: ";" } },
});

/**
 * x86 assembly in AT&T syntax, as flick emits it. gas predates registers such as %r14, knows only
 * some directives and misses labels that start with a dot, such as .LBB0_2:, so those are
 * recognised here.
 */
export const asmLanguage = StreamLanguage.define({
  ...gas,
  token(stream, state) {
    if (stream.match(/^%\w+/)) return "variableName.special";
    if (stream.match(/^\$-?\w+/)) return "number";
    const style = gas.token(stream, state);
    if (style || !stream.current().startsWith(".")) return style;
    if (stream.eat(":")) return "tag";
    const startsLine = stream.string.slice(0, stream.start).trim() === "";
    return startsLine ? "builtin" : null;
  },
});

// Colours come from global.css so they follow the theme. In assembly, labels are tagName,
// directives standard(variableName) and registers special(variableName).
const highlighting = HighlightStyle.define([
  { tag: tags.keyword, color: "var(--syntax-keyword)", fontWeight: "500" },
  {
    tag: [tags.typeName, tags.special(tags.variableName)],
    color: "var(--syntax-type)",
  },
  { tag: [tags.number, tags.atom], color: "var(--syntax-number)" },
  { tag: tags.string, color: "var(--syntax-string)" },
  {
    tag: [tags.labelName, tags.tagName, tags.function(tags.variableName)],
    color: "var(--syntax-name)",
  },
  {
    tag: [tags.operator, tags.modifier, tags.standard(tags.variableName)],
    color: "var(--color-muted)",
  },
  { tag: tags.comment, color: "var(--syntax-comment)", fontStyle: "italic" },
]);

/** The editor's look on a given background, so the listing can match the pane it replaces. */
function theme(background: string) {
  return EditorView.theme({
    "&": {
      height: "100%",
      fontSize: "13.5px",
      color: "var(--color-fg)",
      backgroundColor: background,
      isolation: "isolate",
    },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": {
      fontFamily: "var(--font-mono)",
      fontVariantLigatures: "none",
      lineHeight: "1.65",
    },
    ".cm-content": { padding: "12px 0" },
    ".cm-gutters": {
      backgroundColor: background,
      color: "var(--color-faint)",
      border: "none",
    },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 12px 0 16px" },
    ".cm-activeLine, .cm-activeLineGutter": {
      backgroundColor: "var(--active-line)",
    },
    ".cm-activeLineGutter": { color: "var(--color-muted)" },
    // The long selector matches the specificity of CodeMirror's own focused-selection style, so it wins.
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground":
      {
        backgroundColor: "var(--selection)",
      },
    "&.cm-focused .cm-matchingBracket": {
      backgroundColor: "var(--selection)",
      outline: "none",
    },
    ".cm-cursor": {
      borderLeftColor: "var(--color-accent)",
      borderLeftWidth: "2px",
    },
  });
}

export function createEditor(
  parent: HTMLElement,
  doc: string,
  onChange: (code: string) => void,
) {
  return new EditorView({
    parent,
    doc,
    extensions: [
      lineNumbers(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      drawSelection(),
      history(),
      flickLanguage,
      syntaxHighlighting(highlighting),
      indentUnit.of("    "),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        indentWithTab,
      ]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) onChange(update.state.doc.toString());
      }),
      EditorView.contentAttributes.of({ "aria-label": "Flick code" }),
      theme("var(--color-surface)"),
    ],
  });
}

/** Replaces the whole document as one undoable edit. */
export function setCode(editor: EditorView, code: string) {
  editor.dispatch({
    changes: { from: 0, to: editor.state.doc.length, insert: code },
  });
}

const listingExtensions = [
  lineNumbers(),
  drawSelection(),
  EditorState.readOnly.of(true),
  // Assemblers line operands up on 8-column tab stops.
  EditorState.tabSize.of(8),
  keymap.of(defaultKeymap),
  syntaxHighlighting(highlighting),
  // Focusable for keyboard selection, but a tap shouldn't open a phone's keyboard.
  EditorView.contentAttributes.of({ inputmode: "none" }),
  theme("var(--color-sunken)"),
];

/** A read-only view for compiler output, filled by showListing. */
export function createListing(parent: HTMLElement) {
  return new EditorView({ parent, extensions: listingExtensions });
}

/** Replaces the listing with fresh text, scrolled to the top. */
export function showListing(
  listing: EditorView,
  text: string,
  language: Language,
  label: string,
) {
  const state = EditorState.create({
    doc: text,
    extensions: [
      listingExtensions,
      language,
      EditorView.contentAttributes.of({ "aria-label": label }),
    ],
  });
  listing.setState(state);
}

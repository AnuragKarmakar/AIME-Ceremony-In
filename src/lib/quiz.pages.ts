import {
  DEFAULT_QUIZ,
  type QuizContent,
  type QuizQuestion,
  type QuizSection,
  type QuizTheme,
} from "./quiz.data";

/**
 * Presentation layer over a quiz's themes: splits each theme into pages of at
 * most 4 questions, so no page needs a long scroll, and pairs pages into
 * screens. Question ids (and so the stored answers) are unchanged; this only
 * decides what shows together. The quiz itself comes from Wagtail, with the
 * built-in copy in quiz.data.ts as the fallback.
 */

/** No page ever shows more than this many questions. */
export const MAX_QUESTIONS_PER_PAGE = 4;

/** XP awarded for each completed page (shown as a toast, added to the header total). */
export const XP_PER_QUIZ_PAGE = 25;

/** One section's slice of questions on a page. `part` is set when a long section spans pages. */
export type QuizPageBlock = {
  section: QuizSection;
  questions: QuizQuestion[];
  part?: { index: number; of: number };
};

export type QuizPage = {
  themeIdx: number;
  blocks: QuizPageBlock[];
  questionCount: number;
};

/**
 * A screen shows up to two pages (cards) side by side. Pairs never cross a
 * theme boundary, so a theme with an odd number of pages ends on a single card.
 */
export type QuizScreenDef = { themeIdx: number; pageIdxs: number[] };

export type QuizLayout = {
  themes: QuizTheme[];
  pages: QuizPage[];
  screens: QuizScreenDef[];
  /** Screen index for each page index. */
  pageToScreen: number[];
  totalQuestions: number;
  /** Every question at the middle of its scale: the starting answers. */
  defaultAnswers: Record<string, number>;
  /** Number of options on each question's scale, by question id. */
  scaleSizes: Record<string, number>;
};

/** Splits n questions into the fewest chunks of at most `max`, as evenly as possible (13 -> 4,3,3,3). */
function chunk<T>(items: T[], max: number): T[][] {
  const count = Math.ceil(items.length / max);
  const out: T[][] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const size = Math.ceil((items.length - start) / (count - i));
    out.push(items.slice(start, start + size));
    start += size;
  }
  return out;
}

function packPages(themes: QuizTheme[]): QuizPage[] {
  const pages: QuizPage[] = [];
  themes.forEach((theme, themeIdx) => {
    let current: QuizPage | null = null;
    for (const section of theme.sections) {
      const parts = chunk(section.questions, MAX_QUESTIONS_PER_PAGE);
      parts.forEach((questions, index) => {
        const block: QuizPageBlock = {
          section,
          questions,
          ...(parts.length > 1 ? { part: { index: index + 1, of: parts.length } } : {}),
        };
        // Short sections share a page; a page never mixes themes or exceeds the cap.
        if (!current || current.questionCount + questions.length > MAX_QUESTIONS_PER_PAGE) {
          current = { themeIdx, blocks: [], questionCount: 0 };
          pages.push(current);
        }
        current.blocks.push(block);
        current.questionCount += questions.length;
      });
    }
  });
  return pages;
}

/**
 * Keeps each theme's page count but redistributes its questions so every page
 * holds the same number (or one more on the earlier pages). Sections that end
 * up split across pages are labelled "x of n" over the whole theme.
 */
function balancePages(themes: QuizTheme[], packed: QuizPage[]): QuizPage[] {
  const out: QuizPage[] = [];
  themes.forEach((_, themeIdx) => {
    const count = packed.filter((p) => p.themeIdx === themeIdx).length;
    if (count === 0) return;
    const flat = packed
      .filter((p) => p.themeIdx === themeIdx)
      .flatMap((p) => p.blocks.flatMap((b) => b.questions.map((q) => ({ section: b.section, q }))));
    const base = Math.floor(flat.length / count);
    const extra = flat.length % count;

    const slices: (typeof flat)[] = [];
    let start = 0;
    for (let i = 0; i < count; i++) {
      const size = base + (i < extra ? 1 : 0);
      slices.push(flat.slice(start, start + size));
      start += size;
    }

    // How many pages each section appears on, for the "x of n" label.
    const pieces = new Map<string, number>();
    for (const slice of slices)
      for (const key of new Set(slice.map((e) => e.section.key)))
        pieces.set(key, (pieces.get(key) ?? 0) + 1);
    const seen = new Map<string, number>();

    for (const slice of slices) {
      const blocks: QuizPageBlock[] = [];
      for (const { section, q } of slice) {
        const last = blocks[blocks.length - 1];
        if (last && last.section.key === section.key) last.questions.push(q);
        else blocks.push({ section, questions: [q] });
      }
      for (const b of blocks) {
        const of = pieces.get(b.section.key) ?? 1;
        const index = (seen.get(b.section.key) ?? 0) + 1;
        seen.set(b.section.key, index);
        if (of > 1) b.part = { index, of };
      }
      out.push({ themeIdx, blocks, questionCount: slice.length });
    }
  });
  return out;
}

function buildScreens(pages: QuizPage[]): QuizScreenDef[] {
  const screens: QuizScreenDef[] = [];
  pages.forEach((p, i) => {
    const last = screens[screens.length - 1];
    if (last && last.themeIdx === p.themeIdx && last.pageIdxs.length < 2) last.pageIdxs.push(i);
    else screens.push({ themeIdx: p.themeIdx, pageIdxs: [i] });
  });
  return screens;
}

/** Pages, screens and starting answers for a quiz (mergeQuiz guarantees at least one question). */
export function buildQuizLayout(quiz: QuizContent): QuizLayout {
  const themes = quiz.themes.length > 0 ? quiz.themes : DEFAULT_QUIZ.themes;
  const pages = balancePages(themes, packPages(themes));
  const screens = buildScreens(pages);
  const defaultAnswers: Record<string, number> = {};
  const scaleSizes: Record<string, number> = {};
  for (const theme of themes)
    for (const section of theme.sections)
      for (const q of section.questions) {
        defaultAnswers[q.id] = Math.floor((section.scale.length - 1) / 2);
        scaleSizes[q.id] = section.scale.length;
      }
  return {
    themes,
    pages,
    screens,
    pageToScreen: screens.flatMap((s, si) => s.pageIdxs.map(() => si)),
    totalQuestions: pages.reduce((n, p) => n + p.questionCount, 0),
    defaultAnswers,
    scaleSizes,
  };
}

export const DEFAULT_QUIZ_LAYOUT = buildQuizLayout(DEFAULT_QUIZ);

/**
 * The answers to submit: one for every question in the current quiz, inside
 * its scale. A saved answer to a question that has since been removed is
 * dropped, and one beyond a scale that has since been shortened is capped, so
 * Airtable only ever gets answers that fit the quiz the applicant saw.
 */
export function answersForSubmission(
  layout: QuizLayout,
  answers: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, fallback] of Object.entries(layout.defaultAnswers)) {
    const v = answers[id];
    const max = layout.scaleSizes[id] - 1;
    out[id] =
      typeof v === "number" && Number.isFinite(v)
        ? Math.min(Math.max(Math.round(v), 0), max)
        : fallback;
  }
  return out;
}

/* ------------------------- Time estimate ------------------------- */

/**
 * Pace the check-in is designed for. Each question is a short agree or
 * disagree slider, but participants are asked to stop and reflect on each
 * one, so we plan for a minute apiece. This is the only place to change it.
 */
export const SECONDS_PER_QUESTION = 60;

/** Minutes needed for a number of questions at SECONDS_PER_QUESTION, rounded up to whole minutes. */
export function estimateQuizMinutes(questionCount: number): number {
  return Math.ceil((Math.max(questionCount, 0) * SECONDS_PER_QUESTION) / 60);
}

/**
 * The estimate as a plain language range, from about 10 percent under it up to
 * the estimate itself: "about 40 to 45 minutes" for 45 questions. Falls back to
 * a single figure when the range would collapse (very few questions).
 */
export function formatQuizMinutesRange(questionCount: number): string {
  const high = estimateQuizMinutes(questionCount);
  const low = Math.max(Math.floor(high * 0.9), 1);
  if (low >= high) return `about ${high} minute${high === 1 ? "" : "s"}`;
  return `about ${low} to ${high} minutes`;
}

/**
 * Questions on the given screen and every screen after it, i.e. what is still
 * ahead. Counted from the quiz as published, so it follows content changes.
 */
export function questionsFromScreen(layout: QuizLayout, screenIdx: number): number {
  return layout.screens
    .slice(Math.max(screenIdx, 0))
    .reduce((n, s) => n + s.pageIdxs.reduce((m, pi) => m + layout.pages[pi].questionCount, 0), 0);
}

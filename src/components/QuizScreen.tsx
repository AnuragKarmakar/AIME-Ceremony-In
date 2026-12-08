import { memo, useState, type ReactNode } from "react";
import { Clock, Zap } from "lucide-react";
import { FormNav } from "@/components/FormNav";
import { SaveNote } from "@/components/SaveNote";
import type { QuizAnimation, QuizScale, QuizTheme } from "@/lib/quiz.data";
import {
  XP_PER_QUIZ_PAGE,
  estimateQuizMinutes,
  formatQuizMinutesRange,
  questionsFromScreen,
  type QuizLayout,
  type QuizPage,
} from "@/lib/quiz.pages";
import { useQuizLayout } from "@/lib/quiz-context";

/** Screen holding a page, clamped so a stale saved index can't fall out of range. */
const screenOf = (quiz: QuizLayout, pageIdx: number) =>
  quiz.pageToScreen[Math.min(Math.max(pageIdx, 0), quiz.pages.length - 1)];

/** Badge shown on each theme's reward screen, in theme order. */
const THEME_BADGES = [
  "/design/badge-star.png",
  "/design/badge-tick.png",
  "/design/badge-smiley.png",
  "/design/badge-hoodie.png",
  "/design/badge-star.png",
];

/**
 * Animation played once on a theme's reward screen. Each theme picks one in
 * Wagtail; "badge" shows the badge instead of a video.
 */
const THEME_VIDEOS: Record<QuizAnimation, string | null> = {
  "imagine-bloom": "/design/transitions/imagine-bloom.mp4",
  "pigeon-takeoff": "/design/transitions/pigeon-takeoff.mp4",
  "paper-crane-fold": "/design/transitions/paper-crane-fold.mp4",
  "puzzle-snap": "/design/transitions/puzzle-snap.mp4",
  "australia-glow": "/design/transitions/australia-glow.mp4",
  badge: null,
};

export function QuizScreen({
  answers,
  setAnswer,
  pageIdx,
  setPageIdx,
  totalXp,
  onBack,
  onFinish,
  onPageComplete,
  introDone,
  setIntroDone,
}: {
  answers: Record<string, number>;
  setAnswer: (id: string, value: number) => void;
  /** Index of the first page on the current screen. Owned by the parent so it survives a refresh. */
  pageIdx: number;
  setPageIdx: (updater: (i: number) => number) => void;
  totalXp: number;
  onBack: () => void;
  onFinish: () => void;
  /** Called once per completed screen with its last page index, to award XP for every page up to it. */
  onPageComplete: (pageIdx: number) => void;
  /**
   * Whether the participant has moved past the introduction to the first card.
   * Owned by the parent and saved with progress, so resuming mid-survey never
   * sends anyone back through the intro.
   */
  introDone: boolean;
  setIntroDone: (done: boolean) => void;
}) {
  const quiz = useQuizLayout();
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  // Theme whose reward screen is showing, between its last screen and the next theme.
  const [rewardTheme, setRewardTheme] = useState<number | null>(null);

  const screenIdx = screenOf(quiz, pageIdx);
  const screen = quiz.screens[screenIdx];
  const lastPageIdx = screen.pageIdxs[screen.pageIdxs.length - 1];
  const isFirst = screenIdx === 0;
  const isLast = screenIdx === quiz.screens.length - 1;
  const isThemeEnd = quiz.screens[screenIdx + 1]?.themeIdx !== screen.themeIdx;

  const scrollTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  const goPrev = () => {
    if (rewardTheme !== null) {
      setRewardTheme(null);
      setDirection("back");
      scrollTop();
      return;
    }
    if (isFirst) {
      // The intro sits between the Ceremony and the first card.
      setIntroDone(false);
      setDirection("back");
      scrollTop();
      return;
    }
    setDirection("back");
    // Clamped: several clicks before a re-render must not push the index out of range.
    setPageIdx((i) => quiz.screens[Math.max(screenOf(quiz, i) - 1, 0)].pageIdxs[0]);
    scrollTop();
  };

  const advanceScreen = () => {
    setRewardTheme(null);
    setDirection("forward");
    setPageIdx(
      (i) => quiz.screens[Math.min(screenOf(quiz, i) + 1, quiz.screens.length - 1)].pageIdxs[0],
    );
    scrollTop();
  };

  const goNext = () => {
    if (rewardTheme !== null) {
      if (isLast) {
        onFinish();
        return;
      }
      advanceScreen();
      return;
    }
    onPageComplete(lastPageIdx);
    if (isThemeEnd) {
      setDirection("forward");
      setRewardTheme(screen.themeIdx);
      scrollTop();
      return;
    }
    advanceScreen();
  };

  if (!introDone) {
    return (
      <>
        <div
          key="intro"
          className={direction === "forward" ? "animate-step-forward" : "animate-step-back"}
        >
          <QuizIntro />
        </div>
        <FormNav
          onBack={onBack}
          backLabel="Back"
          onNext={() => {
            setDirection("forward");
            setIntroDone(true);
            scrollTop();
          }}
          nextLabel="Continue"
        />
      </>
    );
  }

  if (rewardTheme !== null) {
    return (
      <>
        <ThemeReward
          themeIdx={rewardTheme}
          totalXp={totalXp}
          answered={quiz.pages.slice(0, lastPageIdx + 1).reduce((n, p) => n + p.questionCount, 0)}
          onContinue={advanceScreen}
        />
        <FormNav
          onBack={goPrev}
          backLabel="Back"
          onNext={goNext}
          nextLabel={isLast ? "Continue" : "Keep going"}
          label={`Next: ${quiz.themes[rewardTheme + 1]?.title ?? "Agreements"}`}
        />
      </>
    );
  }

  const theme = quiz.themes[screen.themeIdx];
  const pair = screen.pageIdxs.length > 1;
  const xpForScreen = screen.pageIdxs.length * XP_PER_QUIZ_PAGE;

  return (
    <>
      <div
        key={screenIdx}
        className={`${direction === "forward" ? "animate-step-forward" : "animate-step-back"} grid items-stretch gap-6 pb-24 ${
          pair ? "min-[900px]:grid-cols-2" : ""
        }`}
      >
        {screen.pageIdxs.map((pi, n) => (
          <QuizCard
            key={pi}
            showHeader={n === 0}
            page={quiz.pages[pi]}
            themeIdx={screen.themeIdx}
            theme={theme}
            single={!pair}
            answers={answers}
            setAnswer={setAnswer}
          />
        ))}
      </div>

      <div className="mx-auto mt-6 max-w-xl">
        <QuizProgressDots current={screenIdx} />
        <TimeNote className="mt-4 text-[var(--step-fg-soft)]">
          {formatMinutesLeft(estimateQuizMinutes(questionsFromScreen(quiz, screenIdx)))}
        </TimeNote>
        <SaveNote className="mt-5 text-[var(--step-fg-soft)]" />
      </div>

      <FormNav
        onBack={goPrev}
        backLabel="Back"
        onNext={goNext}
        nextLabel={isLast ? "Continue" : "Next"}
        label={`Screen ${screenIdx + 1} of ${quiz.screens.length} · +${xpForScreen} Energy`}
      />
    </>
  );
}

/**
 * Shown once before the first card. The two paragraphs are approved copy
 * (Asana, Becky Davis): keep the wording exactly as written.
 */
function QuizIntro() {
  const { totalQuestions } = useQuizLayout();
  return (
    <div className="ceremony-card mx-auto max-w-xl p-7 sm:p-10 min-[900px]:max-w-2xl min-[900px]:p-12">
      <div className="font-mono text-[11px] tracking-[0.16em] text-secondary uppercase">
        Relational Check-in
      </div>
      <h2 className="mt-2 text-[30px] leading-tight text-ink min-[900px]:text-[36px]">
        Take a moment to reflect on where you are right now.
      </h2>
      <p className="mt-4 text-[15px] leading-relaxed text-ink/80">
        There are no right or wrong answers. These questions are a chance to share what you think
        and feel today. Later in your IMAGI-NATION journey, you&apos;ll come back to them and see
        what has shifted, grown or changed along the way.
      </p>

      <div className="mt-7 grid gap-2.5 rounded-[18px] bg-primary-soft p-[18px] text-ink/80">
        <TimeNote>This usually takes {formatQuizMinutesRange(totalQuestions)}.</TimeNote>
        <SaveNote />
      </div>
    </div>
  );
}

/** Time still ahead, counting the questions on the current screen. */
const formatMinutesLeft = (minutes: number) =>
  `About ${minutes} minute${minutes === 1 ? "" : "s"} left`;

/** Same one-line shape as SaveNote, with a clock, for time estimates. */
function TimeNote({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <p className={`flex items-start gap-2 text-[13px] leading-relaxed ${className}`}>
      <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function QuizCard({
  page,
  themeIdx,
  theme,
  single,
  showHeader,
  answers,
  setAnswer,
}: {
  page: QuizPage;
  themeIdx: number;
  theme: QuizTheme;
  /** A lone card (odd page count in a theme) is centered at a readable width. */
  single: boolean;
  /** The theme label and blurb appear once per screen, on the first card. */
  showHeader: boolean;
  answers: Record<string, number>;
  setAnswer: (id: string, value: number) => void;
}) {
  const themeCount = useQuizLayout().themes.length;
  return (
    <div
      className={`ceremony-card h-full w-full overflow-x-clip p-7 sm:p-10 min-[900px]:p-8 ${
        single ? "mx-auto max-w-xl min-[900px]:p-10" : ""
      }`}
    >
      {showHeader && (
        <>
          <div className="font-mono text-[11px] tracking-[0.16em] text-secondary uppercase">
            Theme {themeIdx + 1} of {themeCount} — {theme.title}
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/70">{theme.blurb}</p>
        </>
      )}

      <div className="mt-6 grid gap-8">
        {page.blocks.map((block) => (
          <section key={`${block.section.key}-${block.part?.index ?? 0}`}>
            <h2 className="text-[24px] leading-tight text-ink">
              {block.section.title}
              {block.part && (
                <span className="ml-2 align-middle font-mono text-[11px] tracking-[0.1em] text-ink/55 normal-case">
                  {block.part.index} of {block.part.of}
                </span>
              )}
            </h2>
            {block.section.subtitle && (
              <div className="mt-1 font-mono text-[10px] tracking-[0.12em] text-secondary uppercase">
                {block.section.subtitle}
              </div>
            )}
            {block.section.intro && (!block.part || block.part.index === 1) && (
              <p className="mt-2 text-[13px] leading-relaxed text-ink/75">{block.section.intro}</p>
            )}
            <div className="mt-4 grid gap-[26px]">
              {block.questions.map((q) => (
                <QuizQuestionRow
                  key={q.id}
                  id={q.id}
                  prompt={q.prompt}
                  scale={block.section.scale}
                  value={answers[q.id] ?? 0}
                  onChange={setAnswer}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function ThemeReward({
  themeIdx,
  totalXp,
  answered,
  onContinue,
}: {
  themeIdx: number;
  totalXp: number;
  answered: number;
  onContinue: () => void;
}) {
  const quiz = useQuizLayout();
  const theme = quiz.themes[themeIdx];
  const next = quiz.themes[themeIdx + 1];
  const themePages = quiz.pages.filter((p) => p.themeIdx === themeIdx).length;

  const videoSrc = THEME_VIDEOS[theme.animation];

  return (
    // data-quiz-milestone switches the page to the design's blue milestone
    // background while this screen is up (see styles.css).
    <div data-quiz-milestone className="animate-fade-in mx-auto max-w-xl text-center">
      {videoSrc ? (
        <TransitionVideo key={videoSrc} src={videoSrc} />
      ) : (
        <div className="relative mx-auto grid h-[200px] w-full max-w-xs place-items-center">
          {MILESTONE_STARS.map((s, i) => (
            <MilestoneStar key={i} {...s} />
          ))}
          <div className="grid h-44 w-44 place-items-center rounded-full border-[5px] border-ink bg-[#F1D75F]">
            <img
              src={THEME_BADGES[themeIdx % THEME_BADGES.length]}
              alt=""
              className="h-20 w-20 object-contain"
            />
          </div>
        </div>
      )}

      <div className="mt-4 font-mono text-[11px] tracking-[0.16em] text-[var(--step-label)] uppercase">
        Theme {themeIdx + 1} of {quiz.themes.length} complete
      </div>
      <h2 className="mt-2 text-[36px] leading-[1.02] text-white uppercase">
        You made it through {theme.title}
      </h2>
      <p className="mx-auto mt-3 max-w-md text-[15px] text-[var(--step-fg-soft)]">
        {next
          ? `Next up: ${next.title}. ${next.blurb}`
          : "That's the whole check-in. Next up: the agreements."}
      </p>

      <ul
        className="mx-auto mt-7 grid max-w-sm list-none grid-cols-3 gap-3 p-0"
        aria-label="Your progress so far"
      >
        <XpTile label="This theme" value={`+${themePages * XP_PER_QUIZ_PAGE}`} />
        <XpTile label="Total Energy" value={String(totalXp)} />
        <XpTile label="Answered" value={`${answered}/${quiz.totalQuestions}`} />
      </ul>

      <SaveNote className="mx-auto mt-7 max-w-md justify-center text-left text-[var(--step-fg-soft)]" />
    </div>
  );
}

// Plays once, with sound. The click on "Next" that opens this screen counts as
// a user gesture, so unmuted autoplay is normally allowed; if the browser
// still refuses, show the native controls so the viewer can press play.
function TransitionVideo({ src }: { src: string }) {
  const [blocked, setBlocked] = useState(false);

  return (
    <video
      src={src}
      autoPlay
      playsInline
      controls={blocked}
      preload="auto"
      aria-hidden={blocked ? undefined : true}
      className="mx-auto block max-h-64 w-auto max-w-full rounded-[22px]"
      ref={(el) => {
        if (el && el.paused && !el.ended && el.currentTime === 0) {
          el.play().catch(() => setBlocked(true));
        }
      }}
    />
  );
}

function XpTile({ label, value }: { label: string; value: string }) {
  return (
    <li className="rounded-[12px] bg-white p-1.5">
      <div className="py-0.5 font-mono text-[10px] font-bold tracking-[0.08em] text-ink uppercase">
        {label}
      </div>
      <div className="mt-1 flex items-center justify-center gap-1.5 rounded-[9px] bg-[#161F24] py-3.5 font-mono text-lg font-bold text-white">
        <Zap aria-hidden="true" className="h-[18px] w-[18px]" fill="currentColor" strokeWidth={0} />
        {value}
      </div>
    </li>
  );
}

/** Stars scattered around the milestone badge, as in the design (offsets from its centre, in px). */
const MILESTONE_STARS = [
  { x: -109, y: -88, size: 18 },
  { x: -94, y: -102, size: 9, white: true },
  { x: 96, y: -96, size: 18 },
  { x: -139, y: 66, size: 17 },
  { x: 138, y: 52, size: 17 },
];

function MilestoneStar({
  x,
  y,
  size,
  white,
}: {
  x: number;
  y: number;
  size: number;
  white?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className="absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: `calc(50% + ${x}px)`, top: `calc(50% + ${y}px)` }}
    >
      <path
        d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"
        fill={white ? "#FFFFFF" : "#DFE576"}
        stroke={white ? "none" : "#B9A8F2"}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Memoized so dragging one slider only re-renders that row: `scale` is a
// stable array reference (the quiz layout is built once per visit) and `onChange` is the stable
// `setQuizAnswer` callback from the parent, so props are shallow-equal
// (and this bails out of re-rendering) for every sibling question.
const QuizQuestionRow = memo(function QuizQuestionRow({
  id,
  prompt,
  scale,
  value,
  onChange,
}: {
  id: string;
  prompt: string;
  scale: QuizScale;
  value: number;
  onChange: (id: string, value: number) => void;
}) {
  const max = scale.length - 1;
  const isBinary = scale.length === 2;
  const pct = max ? (value / max) * 100 : 0;

  return (
    <div>
      <div className="flex items-start justify-between gap-3.5">
        <p className="m-0 text-sm leading-[1.55] text-ink">{prompt}</p>
        <span className="shrink-0 rounded-full bg-primary-soft px-3 py-1.5 text-[11px] font-bold text-secondary">
          {scale[value]}
        </span>
      </div>

      {isBinary ? (
        <div className="mt-3.5 flex gap-2.5">
          <button
            onClick={() => onChange(id, 0)}
            aria-pressed={value === 0}
            className="flex-1 rounded-[14px] border-2 p-3.5 text-sm font-bold text-ink transition-transform active:scale-[0.93]"
            style={{
              borderColor: value === 0 ? "var(--color-primary)" : "oklch(0.85 0.02 85)",
              background: value === 0 ? "var(--color-primary-soft)" : "oklch(0.99 0.01 85)",
            }}
          >
            {scale[0]}
          </button>
          <button
            onClick={() => onChange(id, 1)}
            aria-pressed={value === 1}
            className="flex-1 rounded-[14px] border-2 p-3.5 text-sm font-bold text-ink transition-transform active:scale-[0.93]"
            style={{
              borderColor: value === 1 ? "var(--color-primary)" : "oklch(0.85 0.02 85)",
              background: value === 1 ? "var(--color-primary-soft)" : "oklch(0.99 0.01 85)",
            }}
          >
            {scale[1]}
          </button>
        </div>
      ) : (
        <div className="cer-scale">
          <input
            type="range"
            min={0}
            max={max}
            step={1}
            value={value}
            onChange={(e) => onChange(id, Number(e.target.value))}
            aria-label={prompt}
            aria-valuetext={scale[value]}
            className="cer-range w-full"
            style={{
              background: `linear-gradient(to right, var(--color-ink) ${pct}%, oklch(0.88 0.02 85) ${pct}%)`,
            }}
          />
          <div aria-hidden="true" className="cer-scale-ticks">
            {scale.map((_, i) => (
              <span
                key={i}
                style={{
                  left: `${max ? (i / max) * 100 : 0}%`,
                  background: i <= value ? "var(--color-ink)" : "oklch(0.16 0.02 280 / 0.3)",
                }}
              />
            ))}
          </div>
          <div aria-hidden="true" className="cer-scale-labels">
            {scale.map((label, i) => (
              <span
                key={i}
                style={{
                  color: i === value ? "var(--color-ink)" : "oklch(0.16 0.02 280 / 0.55)",
                  fontWeight: i === value ? 700 : 500,
                }}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

// Memoized so slider drags (which change `answers`, not the page) don't
// re-render every dot on each tick.
const QuizProgressDots = memo(function QuizProgressDots({ current }: { current: number }) {
  const { screens } = useQuizLayout();
  return (
    <div aria-hidden="true">
      <div className="flex flex-wrap items-center gap-1">
        {screens.map((sc, i) => (
          <span
            key={i}
            className="h-1.5 w-4 rounded-full transition-all duration-300"
            style={{
              background:
                i < current
                  ? "var(--color-ink)"
                  : i === current
                    ? "var(--color-primary)"
                    : "oklch(0.16 0.02 280 / 0.15)",
              marginLeft: i > 0 && screens[i - 1].themeIdx !== sc.themeIdx ? 6 : 0,
            }}
          />
        ))}
      </div>
    </div>
  );
});

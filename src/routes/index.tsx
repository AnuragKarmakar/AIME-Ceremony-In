import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { evaluateStory, type EvaluationResult } from "@/lib/evaluate.functions";
import { submitCeremony } from "@/lib/submit.functions";
import { verifyGoldenTicket } from "@/lib/golden-ticket.functions";
import {
  fetchAgreements,
  fetchCeremonyText,
  fetchCheckIn,
  fetchVisaPaths,
  type AgreementContent,
  type VisaPathContent,
} from "@/lib/wagtail.functions";
import { LanguageCombobox } from "@/components/LanguageCombobox";
import { OtherLanguagesPicker } from "@/components/OtherLanguagesPicker";
import { QuizScreen } from "@/components/QuizScreen";
import { AgreementsScreen } from "@/components/AgreementsScreen";
import { SplashScreen } from "@/components/SplashScreen";
import { XpToast } from "@/components/XpToast";
import { FormNav } from "@/components/FormNav";
import { CeremonyTextContext, useCeremonyText } from "@/lib/ceremony-text-context";
import { fillPlaceholders } from "@/lib/ceremony-text";
import { SaveNote } from "@/components/SaveNote";
import {
  answersForSubmission,
  buildQuizLayout,
  XP_PER_QUIZ_PAGE,
  type QuizLayout,
} from "@/lib/quiz.pages";
import { QuizLayoutContext } from "@/lib/quiz-context";
import { ChevronDown, Loader2, Lock, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";

export const Route = createFileRoute("/")({
  component: CeremonyIn,
  // Screen copy (Ceremony text) and the Relational Check-in quiz from Wagtail,
  // fetched with the page so the server-rendered HTML already has them. Never
  // fails: without the CMS each falls back to its built-in copy.
  loader: async () => {
    const [text, quiz] = await Promise.all([fetchCeremonyText(), fetchCheckIn()]);
    return { text, quiz };
  },
});

type StepKey =
  | "welcome"
  | "path"
  | "identity"
  | "languages"
  | "story"
  | "result"
  | "quiz"
  | "agreements"
  | "journey";

// The Ceremony (result) step sits before the quiz on purpose: an applicant
// who doesn't pass the reflection evaluation (canProceed === false) never
// reaches the Relational Check-in survey. Agreements sit after the quiz and
// before River Run.

const STEPS: { key: StepKey; label: string }[] = [
  { key: "welcome", label: "Welcome" },
  { key: "path", label: "Visa Path" },
  { key: "identity", label: "Who you are" },
  { key: "languages", label: "Your languages" },
  { key: "story", label: "Your story" },
  { key: "result", label: "Ceremony" },
  { key: "quiz", label: "Relational Check-in" },
  { key: "agreements", label: "Agreements" },
  { key: "journey", label: "River Run" },
];

type StepTheme = {
  bg: string;
  tone: "dark" | "light";
  /** Gold labels fall below 4.5:1 on this background, so labels use cream. */
  creamLabel?: boolean;
};

/**
 * Approved step backgrounds (the design's level swatches: solids reduce
 * visual anxiety, unlike gradients). Each step draws one at random; bright
 * mustard (#CFC52C) was removed after design review. Light backgrounds switch
 * the text on them to dark ink for contrast.
 */
const STEP_PALETTE: StepTheme[] = [
  { bg: "#47289F", tone: "dark" }, // Indigo (first screen, before any step change)
  { bg: "#571397", tone: "dark" },
  { bg: "#005454", tone: "dark" },
  { bg: "#0404AC", tone: "dark" },
  { bg: "#7989FF", tone: "light" },
  { bg: "#AA2E00", tone: "dark", creamLabel: true },
  { bg: "#2D712A", tone: "dark", creamLabel: true },
];

/** Picks a random approved background, never the one already showing. */
function pickStepTheme(current: StepTheme): StepTheme {
  const options = STEP_PALETTE.filter((theme) => theme !== current);
  return options[Math.floor(Math.random() * options.length)];
}

/** Shows every occurrence of `phrase` in `text` in the given colour. */
function highlightPhrase(text: string, phrase: string, color: string): React.ReactNode {
  return text.split(phrase).flatMap((part, i) =>
    i === 0
      ? [part]
      : [
          <span key={i} style={{ color }}>
            {phrase}
          </span>,
          part,
        ],
  );
}

/** Fills {first_name} with the applicant's first name, set in an accent colour. */
function withFirstName(template: string, name: string, className: string): React.ReactNode {
  return template.split("{first_name}").flatMap((part, i) =>
    i === 0
      ? [part]
      : [
          <span key={i} className={className}>
            {name}
          </span>,
          part,
        ],
  );
}

/** CSS variables for text and accents that sit directly on the step background. */
function stepThemeVars({ bg, tone, creamLabel }: StepTheme): React.CSSProperties {
  const vars =
    tone === "dark"
      ? {
          "--step-fg": "oklch(0.99 0.01 85)",
          "--step-fg-soft": "oklch(0.99 0.01 85 / 0.88)",
          "--step-fg-faint": "oklch(0.99 0.01 85 / 0.25)",
          "--step-label": creamLabel ? "oklch(0.99 0.01 85)" : "var(--color-gold)",
          "--step-highlight": "var(--color-gold)",
          // Form navigation's primary action (the design's gold "NEXT" pill).
          "--step-cta-bg": "#D4BF5C",
          "--step-cta-fg": "var(--color-ink)",
        }
      : {
          "--step-fg": "var(--color-ink)",
          "--step-fg-soft": "oklch(0.16 0.02 280 / 0.82)",
          "--step-fg-faint": "oklch(0.16 0.02 280 / 0.22)",
          "--step-label": "var(--color-ink)",
          "--step-highlight": "oklch(0.99 0.01 85)",
          "--step-cta-bg": "var(--color-ink)",
          "--step-cta-fg": "oklch(0.99 0.01 85)",
        };
  return { "--step-bg": bg, ...vars } as React.CSSProperties;
}

type PathId = "joy-corp" | "presidents" | "schools" | "systems" | "iksl";

const PATHS: {
  id: PathId;
  name: string;
  /** Optional longer title shown under the carousel; the card keeps `name`. */
  fullName?: string;
  tagline: string;
  description: string;
  mono: string;
  swatch: string;
  banner: string;
}[] = [
  {
    id: "joy-corp",
    name: "Joy Corp",
    fullName: "Just Organizations and You Corp",
    tagline: "For organisations rewriting how business feels",
    description:
      "For businesses, organizations, and companies focused on joy, nature, mentoring, peace, IMAGI-NATION, and systems-change at an institutional level.",
    mono: "JC",
    swatch: "oklch(0.70 0.14 45)",
    banner: "/design/path-joy-corp.png",
  },
  {
    id: "presidents",
    name: "IMAGI-NATION Presidents",
    tagline: "For young leaders imagining new nations",
    description:
      "For young people ages 12–30 driving change in schools and communities through leadership, advocacy, and community action projects.",
    mono: "IP",
    swatch: "oklch(0.82 0.14 88)",
    banner: "/design/path-presidents.png",
  },
  {
    id: "schools",
    name: "IMAGI-NATION Schools",
    tagline: "For classrooms that mentor forward",
    description:
      "For teachers, schools, and educator ecosystems creating supportive environments for young people and IMAGI-NATION Presidents.",
    mono: "IS",
    swatch: "oklch(0.70 0.11 190)",
    banner: "/design/path-schools.png",
  },
  {
    id: "systems",
    name: "Systems Change Citizens",
    tagline: "For everyday change makers",
    description:
      "For adults and everyday individuals interested in climate, social justice, diversity and inclusion, and other systems-change projects.",
    mono: "SC",
    swatch: "oklch(0.60 0.12 230)",
    banner: "/design/path-systems.png",
  },
  {
    id: "iksl",
    name: "Indigenous Knowledge Systems Labs",
    tagline: "For custodians of ancient future thinking",
    description:
      "For Indigenous groups and communities building pathways for Indigenous knowledge to be valued, recognized, and exchanged within larger systems. As an IKSL Action Visa Holder, you are invited to contribute to the development pathway of 1000 Indigenous Knowledge Systems Labs, informing systems design globally by the death date of IMAGI-NATION.",
    mono: "IK",
    swatch: "oklch(0.58 0.17 30)",
    banner: "/design/path-iksl.png",
  },
];

// Overlays editable copy (name/tagline/description/order) fetched from
// Wagtail onto the hardcoded PATHS. Mono code, swatch and banner always come
// from PATHS — they're presentation, not CMS content. Falls back to PATHS
// untouched whenever the CMS is unset, unreachable, or hasn't returned a
// given path yet, so the app never shows a broken or empty Visa Path screen.
function mergePaths(base: typeof PATHS, cms: VisaPathContent[] | null): typeof PATHS {
  if (!cms || cms.length === 0) return base;
  const bySlug = new Map(cms.map((c) => [c.slug, c]));
  return [...base]
    .map((p) => {
      const c = bySlug.get(p.id);
      return c ? { ...p, name: c.name, tagline: c.tagline, description: c.description } : p;
    })
    .sort((a, b) => (bySlug.get(a.id)?.order ?? 0) - (bySlug.get(b.id)?.order ?? 0));
}

// Placeholder agreement copy, shown until real content is entered in
// Wagtail. Unlike Visa Paths, agreements have no hardcoded presentation
// fields to preserve — the CMS list is used outright once it returns
// anything, and this fallback only covers the CMS being unset/unreachable.
const AGREEMENTS_FALLBACK: AgreementContent[] = [
  {
    revisionId: null,
    slug: "agreement-one",
    order: 1,
    headerTitle: "Ceremony In #? | Agreement One (placeholder)",
    headerDescription: "Placeholder header description.",
    instructionalTitle: "Acknowledging",
    bodyTitle: "Placeholder body title",
    bodyDescription: "This is placeholder text. Real content will be added via the CMS.",
    submissionInstructionTitle: "Submission",
    submissionTitle: "Placeholder Submission Title",
    submissionDescription: "Placeholder submission description.",
    statements: [
      { id: 1, text: "Placeholder statement one.", kind: "statement", choices: [] },
      { id: 2, text: "Placeholder statement two.", kind: "statement", choices: [] },
    ],
  },
  {
    revisionId: null,
    slug: "agreement-two",
    order: 2,
    headerTitle: "Ceremony In #? | Agreement Two (placeholder)",
    headerDescription: "Placeholder header description.",
    instructionalTitle: "Acknowledging",
    bodyTitle: "Placeholder body title",
    bodyDescription: "This is placeholder text. Real content will be added via the CMS.",
    submissionInstructionTitle: "Submission",
    submissionTitle: "Placeholder Submission Title",
    submissionDescription: "Placeholder submission description.",
    statements: [
      { id: 1, text: "Placeholder statement one.", kind: "statement", choices: [] },
      { id: 2, text: "Placeholder statement two.", kind: "statement", choices: [] },
    ],
  },
];

type Being = { name: string; note: string };

const BEING_DESCRIPTIONS = [
  "A species from the past: something that was here long before you, shaping the world in ways you might not yet see.",
  "A species from the present: a being that holds space in this moment, in the world you move through now. Could be human, could be more-than-human.",
  "A species from the future: a whisper of what’s coming, a presence waiting on the edge of time.",
  "Cultural Indicator Species, a non domesticated species of your choosing. An invite to step deeper into relation",
];

type FormState = {
  goldenTicket: string;
  path: PathId | null;
  firstName: string;
  lastName: string;
  email: string;
  motherTongue: string;
  /** Languages spoken besides the mother tongue. Optional, so may be empty. */
  otherLanguages: string[];
  city: string;
  country: string;
  story: string;
  beings: [Being, Being, Being, Being];
  quizAnswers: Record<string, number>;
  agreementsAccepted: Record<string, boolean>;
  /** Chosen answer id for each multiple-choice question, keyed `${slug}:${statementId}`. */
  agreementAnswers: Record<string, string>;
};

/** An empty form. `quizAnswers` start at the middle of each question's scale. */
function createBlankForm(quizDefaults: Record<string, number>): FormState {
  return {
    goldenTicket: "",
    path: null,
    firstName: "",
    lastName: "",
    email: "",
    motherTongue: "",
    otherLanguages: [],
    city: "",
    country: "",
    story: "",
    beings: [
      { name: "", note: "" },
      { name: "", note: "" },
      { name: "", note: "" },
      { name: "", note: "" },
    ],
    quizAnswers: { ...quizDefaults },
    agreementsAccepted: {},
    agreementAnswers: {},
  };
}

// Local-only progress save so an applicant who closes the tab or refreshes
// mid-ceremony doesn't lose 5-10 minutes of answers. Kept in localStorage
// (not cookies): it never leaves the browser, has plenty of room for 61 quiz
// answers, and survives a closed tab rather than just a closed session.
// Nothing saved here is ever sent to Airtable: the server only hears about an
// applicant when their ceremony ends (see storeSubmission).
const PROGRESS_STORAGE_KEY = "aime-ceremony-in:progress";
const PROGRESS_STORAGE_VERSION = 2;
// Version 1 saves were made before the "Your languages" step existed, so every
// step after "Who you are" sat one place earlier. They are still honoured.
const FIRST_STEP_MOVED_BY_LANGUAGES = 3;

type SavedProgress = {
  version: number;
  stepIdx: number;
  form: FormState;
  evaluation: EvaluationResult | null;
  /** Quiz page the applicant was on, and how many pages earned XP. Optional: older saves lack them. */
  quizPage?: number;
  quizPagesDone?: number;
  /** Whether the check-in intro was passed. Optional: older saves lack it. */
  quizIntroDone?: boolean;
};

/** The final step. Reaching River Run means the ceremony has been submitted. */
const JOURNEY_IDX = STEPS.findIndex((s) => s.key === "journey");
const QUIZ_IDX = STEPS.findIndex((s) => s.key === "quiz");

/** A saved page number, kept inside [0, max] even if the stored value is stale or corrupt. */
const toIndex = (v: unknown, max: number) =>
  Math.min(Math.max(typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : 0, 0), max);

function loadSavedProgress(quiz: QuizLayout): SavedProgress | null {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    // Bail on anything that doesn't look like our own shape — a version bump
    // after a form-field change, corrupted JSON, or another app's leftover key.
    if (
      (parsed.version !== PROGRESS_STORAGE_VERSION && parsed.version !== 1) ||
      !parsed.form ||
      typeof parsed.stepIdx !== "number" ||
      !Number.isInteger(parsed.stepIdx)
    ) {
      return null;
    }
    // Translate an older save's step number to today's step list.
    if (parsed.version === 1 && parsed.stepIdx >= FIRST_STEP_MOVED_BY_LANGUAGES) {
      parsed.stepIdx += 1;
    }
    // A save sitting on River Run belongs to a ceremony that was already
    // submitted (older builds saved again after finishing). Offering it as
    // something to continue would let the applicant submit a second time.
    if (parsed.stepIdx >= JOURNEY_IDX) {
      clearSavedProgress();
      return null;
    }
    if (parsed.stepIdx < 1) return null;

    // Fill in anything a save from an older build lacks, so a field added to
    // the form later never arrives undefined.
    const blank = createBlankForm(quiz.defaultAnswers);
    const saved = parsed.form;
    return {
      version: PROGRESS_STORAGE_VERSION,
      stepIdx: parsed.stepIdx,
      form: {
        ...blank,
        ...saved,
        beings: blank.beings.map((b, i) => ({ ...b, ...saved.beings?.[i] })) as FormState["beings"],
        quizAnswers: { ...blank.quizAnswers, ...saved.quizAnswers },
        agreementsAccepted: { ...saved.agreementsAccepted },
        agreementAnswers: { ...saved.agreementAnswers },
        otherLanguages: Array.isArray(saved.otherLanguages)
          ? saved.otherLanguages.filter((l): l is string => typeof l === "string")
          : [],
      },
      evaluation: parsed.evaluation ?? null,
      // The quiz may have been edited since: page numbers are kept in range,
      // and answers to removed questions are dropped when submitting.
      quizPage: toIndex(parsed.quizPage, quiz.pages.length - 1),
      quizPagesDone: toIndex(parsed.quizPagesDone, quiz.pages.length),
      // A save from before the intro existed that is already in (or past) the
      // check-in counts as having seen it, so nobody resuming mid-survey is
      // sent back through the intro.
      quizIntroDone:
        typeof parsed.quizIntroDone === "boolean"
          ? parsed.quizIntroDone
          : parsed.stepIdx >= QUIZ_IDX,
    };
  } catch {
    return null;
  }
}

function clearSavedProgress() {
  try {
    localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Nothing to clean up if storage isn't available (e.g. private browsing).
  }
}

function CeremonyIn() {
  const [stepIdx, setStepIdx] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const step = STEPS[stepIdx].key;
  const { text, quiz } = Route.useLoaderData();
  const quizLayout = useMemo(() => buildQuizLayout(quiz), [quiz]);
  // What the applicant sees when the identity-step ticket check does not pass.
  const ticketMessages = {
    invalid: text.ticketInvalid,
    unavailable: text.ticketUnavailable,
    rate_limited: text.ticketRateLimited,
  };

  // Background for the current step. Starts on the first palette colour so the
  // server and client render the same thing, then a new colour is drawn only
  // when the step changes (never during render), so it can't change mid-step.
  const [stepTheme, setStepTheme] = useState(STEP_PALETTE[0]);
  const themedStepIdx = useRef(0);
  useEffect(() => {
    if (themedStepIdx.current === stepIdx) return;
    themedStepIdx.current = stepIdx;
    setStepTheme((current) => pickStepTheme(current));
  }, [stepIdx]);

  useEffect(() => {
    document.body.style.backgroundColor = stepTheme.bg;
  }, [stepTheme]);

  // Gently return to the top whenever the step changes so each screen
  // starts in view instead of wherever the last one was scrolled to.
  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }, [stepIdx]);
  // Lazy initializer: the object literal below (including the beings array)
  // is only ever constructed once, on mount, instead of being rebuilt and
  // discarded on every re-render.
  const [form, setForm] = useState<FormState>(() => createBlankForm(quizLayout.defaultAnswers));

  // Whether an earlier visit left progress on this device. Read in an effect
  // rather than during render: the server cannot see localStorage, so a render
  // that read it would not match the server-rendered page and React would warn
  // about hydration. The applicant stays on the Welcome screen either way;
  // resuming happens only if they choose to, via the prompt rendered there.
  const [savedProgress, setSavedProgress] = useState<SavedProgress | null>(null);
  const [progressChecked, setProgressChecked] = useState(false);
  const [resumeDecided, setResumeDecided] = useState(false);
  useEffect(() => {
    setSavedProgress(loadSavedProgress(quizLayout));
    setProgressChecked(true);
  }, [quizLayout]);

  const [evaluation, setEvaluation] = useState<EvaluationResult | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const runEvaluate = useServerFn(evaluateStory);
  const runSubmit = useServerFn(submitCeremony);

  // Golden Ticket numbers are checked against Airtable (and the applicant's
  // name) when they leave the identity step, the first point where both names
  // are known. The server re-checks at evaluation and submission, so this is
  // about telling the applicant early, not about trust.
  const runVerifyTicket = useServerFn(verifyGoldenTicket);
  const [ticketChecking, setTicketChecking] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const verifiedTicketKey = useRef("");

  // What has been sent to Airtable so far. Each kind is stored at most once,
  // so navigating back and forward through the end of the flow never stores the
  // same applicant twice. "blocked" is an applicant stopped at the verdict;
  // "complete" is a finished ceremony and is final.
  const storedRef = useRef<"none" | "blocked" | "complete">("none");
  const [submitBusy, setSubmitBusy] = useState(false);
  // Sticky until a write succeeds, so River Run can offer a retry.
  const [submitFailed, setSubmitFailed] = useState(false);
  // True once Airtable has the finished ceremony. From then on nothing is saved locally.
  const [ceremonyStored, setCeremonyStored] = useState(false);

  const runFetchVisaPaths = useServerFn(fetchVisaPaths);
  const { data: cmsVisaPaths } = useQuery({
    queryKey: ["visa-paths"],
    queryFn: () => runFetchVisaPaths(),
    staleTime: 60_000,
  });
  const paths = mergePaths(PATHS, cmsVisaPaths ?? null);

  const runFetchAgreements = useServerFn(fetchAgreements);
  const { data: cmsAgreements } = useQuery({
    queryKey: ["agreements"],
    queryFn: () => runFetchAgreements(),
    staleTime: 60_000,
  });
  const agreements =
    cmsAgreements && cmsAgreements.length > 0
      ? [...cmsAgreements].sort((a, b) => a.order - b.order)
      : AGREEMENTS_FALLBACK;

  const setField = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  // A stale "no match" message should not outlive the inputs it was about.
  useEffect(() => {
    setTicketError(null);
  }, [form.goldenTicket, form.firstName, form.lastName]);

  // Not memoized: every check here is a handful of cheap string ops, and
  // `form` changes on every keystroke anyway (the only step where this
  // matters), so a useMemo would never hit its cache in practice.
  let canAdvance = true;
  let blockedReason = "";
  if (step === "path") {
    canAdvance = form.path !== null;
    if (!canAdvance) blockedReason = "Choose a visa path to continue.";
  } else if (step === "identity") {
    canAdvance = Boolean(
      form.firstName.trim() &&
      form.lastName.trim() &&
      /\S+@\S+\.\S+/.test(form.email) &&
      form.motherTongue.trim() &&
      form.city.trim() &&
      form.country.trim(),
    );
    if (!canAdvance) blockedReason = "Fill in every required field, including a valid email.";
    else if (ticketChecking) {
      canAdvance = false;
      blockedReason = "Checking your Golden Ticket…";
    } else if (ticketError) {
      canAdvance = false;
      blockedReason = "Fix or remove your Golden Ticket to continue.";
    }
  } else if (step === "story") {
    canAdvance =
      form.story.trim().length >= 10 &&
      form.beings.every((b) => b.name.trim().length > 0) &&
      !evaluating;
    if (!canAdvance) {
      const missingBeings = 4 - form.beings.filter((b) => b.name.trim()).length;
      blockedReason =
        form.story.trim().length < 10
          ? "Write at least a sentence of your reflection."
          : missingBeings > 0
            ? `Name ${missingBeings} more being${missingBeings === 1 ? "" : "s"} to continue.`
            : "";
    }
  } else if (step === "result") canAdvance = evaluation?.canProceed !== false;

  // Stable reference so the memoized QuizQuestionRow children only re-render
  // when their own value changes, not on every sibling slider drag.
  // Quiz position lives here (not in QuizScreen) so a refresh resumes on the
  // same page; quizPagesDone counts pages that have already earned XP.
  const [quizPage, setQuizPage] = useState(0);
  const [quizPagesDone, setQuizPagesDone] = useState(0);
  // Whether the check-in intro has been passed; saved so a resume skips it.
  const [quizIntroDone, setQuizIntroDone] = useState(false);
  const xp = stepIdx * 100 + quizPagesDone * XP_PER_QUIZ_PAGE;

  const setQuizAnswer = useCallback((id: string, v: number) => {
    setForm((f) => ({ ...f, quizAnswers: { ...f.quizAnswers, [id]: v } }));
  }, []);

  const setAgreementAccepted = useCallback((key: string, v: boolean) => {
    setForm((f) => ({ ...f, agreementsAccepted: { ...f.agreementsAccepted, [key]: v } }));
  }, []);

  const setAgreementAnswer = useCallback((key: string, choiceId: string) => {
    setForm((f) => ({ ...f, agreementAnswers: { ...f.agreementAnswers, [key]: choiceId } }));
  }, []);

  const goTo = (key: StepKey) => {
    const target = STEPS.findIndex((s) => s.key === key);
    setDirection(target >= stepIdx ? "forward" : "back");
    setStepIdx(target);
  };

  // Nothing worth saving at the Welcome screen itself (a blank form), and
  // skipping it here also means we never overwrite a saved session with a
  // fresh blank one before the applicant has chosen to resume or start over.
  // The same holds until we have actually looked for an earlier save. River Run
  // is never saved either: a finished ceremony must not come back as something
  // to continue.
  useEffect(() => {
    if (!progressChecked || (savedProgress && !resumeDecided)) return;
    if (stepIdx === 0 || step === "journey" || ceremonyStored) return;
    try {
      const payload: SavedProgress = {
        version: PROGRESS_STORAGE_VERSION,
        stepIdx,
        form,
        evaluation,
        quizPage,
        quizPagesDone,
        quizIntroDone,
      };
      localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Storage full or unavailable — progress just won't resume, not fatal.
    }
  }, [
    progressChecked,
    savedProgress,
    resumeDecided,
    ceremonyStored,
    step,
    form,
    stepIdx,
    evaluation,
    quizPage,
    quizPagesDone,
    quizIntroDone,
  ]);

  const resumeProgress = () => {
    if (!savedProgress) return;
    setForm(savedProgress.form);
    setEvaluation(savedProgress.evaluation);
    setQuizPage(savedProgress.quizPage ?? 0);
    setQuizPagesDone(savedProgress.quizPagesDone ?? 0);
    setQuizIntroDone(savedProgress.quizIntroDone ?? false);
    setDirection("forward");
    setStepIdx(savedProgress.stepIdx);
    setResumeDecided(true);
  };

  const discardProgress = () => {
    clearSavedProgress();
    setResumeDecided(true);
  };

  // Stores the applicant at whichever point their journey ends: straight after
  // a blocking verdict ("blocked"), or after Agreements, the last step before
  // River Run, for everyone who gets that far ("complete"). Anything short of
  // that stays in this browser (see the progress save above) and is never sent.
  //
  // Deliberately never blocks navigation. The applicant has finished the
  // ceremony either way, and a storage outage should not strand them on the
  // last screen. It does report whether the write went through, so the caller
  // can keep the local save and offer a retry rather than discard the only
  // copy of a submission Airtable never received.
  //
  // A blocked applicant who revises their reflection and gets through is stored
  // again when they finish: the earlier record is the blocked attempt, not the
  // completed ceremony.
  //
  // Agreements are only sent once the applicant has been through that step,
  // as the version they were shown (revision id) plus the statements they
  // ticked; the server verifies both against the live CMS.
  const storeSubmission = async (
    kind: "blocked" | "complete",
    result: EvaluationResult | null,
    quizAnswers?: Record<string, number>,
    includeAgreements = false,
  ): Promise<boolean> => {
    if (storedRef.current === "complete" || storedRef.current === kind) return true;
    const previous = storedRef.current;
    storedRef.current = kind;
    setSubmitBusy(true);

    try {
      await runSubmit({
        data: {
          goldenTicket: form.goldenTicket,
          path: form.path,
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          motherTongue: form.motherTongue,
          otherLanguages: form.otherLanguages,
          city: form.city,
          country: form.country,
          story: form.story,
          beings: form.beings.map((b) => ({ name: b.name, note: b.note })),
          ...(quizAnswers ? { quizAnswers } : {}),
          ...(includeAgreements
            ? {
                agreements: agreements.map((a) => ({
                  slug: a.slug,
                  revisionId: a.revisionId,
                  acceptedStatementIds: a.statements
                    .filter((s) => s.kind === "statement")
                    .filter((s) => form.agreementsAccepted[`${a.slug}:${s.id}`])
                    .map((s) => s.id),
                  answers: a.statements
                    .filter((s) => s.kind === "question")
                    .map((s) => ({
                      statementId: s.id,
                      choiceId: form.agreementAnswers[`${a.slug}:${s.id}`] ?? "",
                    }))
                    .filter((answer) => answer.choiceId),
                })),
              }
            : {}),
          ...(result ? { evaluation: result } : {}),
        },
      });
      setSubmitFailed(false);
      return true;
    } catch (e) {
      // Allow a later attempt rather than losing the applicant entirely.
      storedRef.current = previous;
      setSubmitFailed(true);
      console.error("Could not store the ceremony submission.", e);
      return false;
    } finally {
      setSubmitBusy(false);
    }
  };

  // Finishing the ceremony. The saved progress is dropped only once Airtable
  // has the submission; if the write fails it stays, so the applicant can retry
  // from River Run or come back later and continue from Agreements.
  const completeCeremony = async () => {
    const stored = await storeSubmission(
      "complete",
      evaluation,
      answersForSubmission(quizLayout, form.quizAnswers),
      true,
    );
    if (stored) {
      setCeremonyStored(true);
      clearSavedProgress();
    }
  };

  const [showXpToast, setShowXpToast] = useState(false);
  const [xpToastAmount, setXpToastAmount] = useState(100);
  const xpToastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const popXpToast = (amount = 100) => {
    setXpToastAmount(amount);
    setShowXpToast(true);
    clearTimeout(xpToastTimer.current);
    xpToastTimer.current = setTimeout(() => setShowXpToast(false), 1400);
  };

  const next = async () => {
    setDirection("forward");
    if (step === "agreements") {
      void completeCeremony();
      setStepIdx((i) => Math.min(i + 1, STEPS.length - 1));
      popXpToast();
      return;
    }
    if (step === "identity" && form.goldenTicket.trim()) {
      const key =
        `${form.goldenTicket.trim()}|${form.firstName.trim()}|${form.lastName.trim()}`.toLowerCase();
      if (verifiedTicketKey.current !== key) {
        setTicketChecking(true);
        setTicketError(null);
        try {
          const outcome = await runVerifyTicket({
            data: {
              ticket: form.goldenTicket,
              firstName: form.firstName,
              lastName: form.lastName,
            },
          });
          if (outcome !== "valid") {
            setTicketError(ticketMessages[outcome]);
            return;
          }
          verifiedTicketKey.current = key;
        } catch {
          setTicketError(ticketMessages.unavailable);
          return;
        } finally {
          setTicketChecking(false);
        }
      }
    }
    if (step === "story") {
      setEvaluating(true);
      setEvalError(null);
      try {
        const result = await runEvaluate({
          data: {
            story: form.story,
            path: form.path,
            name: `${form.firstName} ${form.lastName}`.trim(),
            firstName: form.firstName,
            lastName: form.lastName,
            goldenTicket: form.goldenTicket,
            beings: form.beings
              .map((b) =>
                b.note.trim()
                  ? `${b.name.trim()} (note: ${b.note.trim()})`
                  : `${b.name.trim()} (no note given)`,
              )
              .filter(Boolean),
          },
        });
        setEvaluation(result);
        // A blocked applicant never reaches the quiz, so this is the only
        // chance to record them.
        if (!result.canProceed) {
          void storeSubmission("blocked", result);
        }
        goTo("result");
        popXpToast();
      } catch (e) {
        setEvalError(
          e instanceof Error ? e.message : "Something went wrong while reading your reflection.",
        );
      } finally {
        setEvaluating(false);
      }
      return;
    }
    setStepIdx((i) => Math.min(i + 1, STEPS.length - 1));
    popXpToast();
  };

  // Lets an applicant through when Gemini itself is down (503) rather than
  // stranding them on the story step. Marked yellow/adminReview so a human
  // still reads the reflection the AI never got to see.
  const skipEvaluation = () => {
    setEvalError(null);
    const fallback: EvaluationResult = {
      verdict: "yellow",
      headline: "Your reflection wasn't reviewed automatically.",
      reason:
        "The AI reviewer was temporarily unavailable, so a mentor will read your reflection by hand before you continue down the river.",
      canProceed: true,
      adminReview: true,
    };
    setEvaluation(fallback);
    setDirection("forward");
    goTo("result");
    popXpToast();
  };

  const completeQuizPage = (pageIdx: number) => {
    // pageIdx is the last page on the screen just finished; award every page up to it once.
    if (pageIdx + 1 > quizPagesDone) {
      setQuizPagesDone(pageIdx + 1);
      popXpToast((pageIdx + 1 - quizPagesDone) * XP_PER_QUIZ_PAGE);
    }
  };

  const back = () => {
    setDirection("back");
    setStepIdx((i) => Math.max(i - 1, 0));
  };

  // The identity badge (name + Visa Path) appears in the header once the
  // applicant has moved past the "Who you are" step, replacing the small
  // card that used to sit above the reflection input.
  const identityIdx = STEPS.findIndex((s) => s.key === "identity");
  const storyIdx = STEPS.findIndex((s) => s.key === "story");
  const quizIdx = STEPS.findIndex((s) => s.key === "quiz");
  const agreementsIdx = STEPS.findIndex((s) => s.key === "agreements");
  const showIdentityBadge = stepIdx > identityIdx;
  const fullName = `${form.firstName} ${form.lastName}`.trim();
  const pathName = paths.find((p) => p.id === form.path)?.name ?? null;

  return (
    <CeremonyTextContext.Provider value={text}>
      <QuizLayoutContext.Provider value={quizLayout}>
        <div className="step-theme" style={stepThemeVars(stepTheme)}>
          <SplashScreen />
          <div
            aria-hidden="true"
            className="fixed inset-0"
            style={{ background: "var(--step-bg)" }}
          />
          <XpToast show={showXpToast} amount={xpToastAmount} />
          <main
            className={`relative z-[1] mx-auto flex min-h-dvh flex-col px-5 py-[52px] pb-[90px] ${
              step === "quiz" ? "max-w-3xl min-[900px]:max-w-6xl" : "max-w-3xl"
            }`}
          >
            <CeremonyHeader
              onHome={() => goTo("welcome")}
              name={showIdentityBadge ? fullName : null}
              pathName={showIdentityBadge ? pathName : null}
              stepIdx={stepIdx}
              totalSteps={STEPS.length}
              xp={xp}
              stepLabel={STEPS[stepIdx].label}
              identityDone={stepIdx > identityIdx}
              storyDone={stepIdx > storyIdx}
              checkinDone={stepIdx > quizIdx}
              agreementsDone={stepIdx > agreementsIdx}
            />

            <section className="mt-8 flex-1 overflow-x-clip">
              <div
                key={stepIdx}
                className={direction === "forward" ? "animate-step-forward" : "animate-step-back"}
              >
                {step === "welcome" && (
                  <WelcomeScreen
                    golden={form.goldenTicket}
                    setGolden={(v) => setField("goldenTicket", v)}
                    onBegin={next}
                    resumeAvailable={Boolean(savedProgress) && !resumeDecided}
                    resumeStepLabel={savedProgress ? STEPS[savedProgress.stepIdx].label : ""}
                    resumeLevel={savedProgress ? savedProgress.stepIdx + 1 : 0}
                    totalLevels={STEPS.length}
                    onResume={resumeProgress}
                    onDiscard={discardProgress}
                  />
                )}
                {step === "path" && (
                  <PathScreen
                    paths={paths}
                    selected={form.path}
                    onSelect={(p) => setField("path", p)}
                  />
                )}
                {step === "identity" && (
                  <IdentityScreen
                    form={form}
                    setField={setField}
                    ticketError={ticketError}
                    onRemoveTicket={() => setField("goldenTicket", "")}
                  />
                )}
                {step === "languages" && (
                  <OtherLanguagesScreen
                    motherTongue={form.motherTongue}
                    languages={form.otherLanguages}
                    setLanguages={(next) => setField("otherLanguages", next)}
                  />
                )}
                {step === "story" && (
                  <StoryScreen
                    story={form.story}
                    setStory={(v) => setField("story", v)}
                    beings={form.beings}
                    setBeing={(i, patch) =>
                      setForm((f) => {
                        const next = [...f.beings] as FormState["beings"];
                        next[i] = { ...next[i], ...patch };
                        return { ...f, beings: next };
                      })
                    }
                    evaluating={evaluating}
                    error={evalError}
                    onSkipEvaluation={skipEvaluation}
                  />
                )}
                {step === "result" && (
                  <ResultScreen paths={paths} form={form} evaluation={evaluation} />
                )}
                {step === "quiz" && (
                  <QuizScreen
                    answers={form.quizAnswers}
                    setAnswer={setQuizAnswer}
                    pageIdx={quizPage}
                    setPageIdx={setQuizPage}
                    totalXp={xp}
                    onBack={back}
                    onFinish={next}
                    onPageComplete={completeQuizPage}
                    introDone={quizIntroDone}
                    setIntroDone={setQuizIntroDone}
                  />
                )}
                {step === "agreements" && (
                  <AgreementsScreen
                    agreements={agreements}
                    accepted={form.agreementsAccepted}
                    setAccepted={setAgreementAccepted}
                    answers={form.agreementAnswers}
                    setAnswer={setAgreementAnswer}
                    onBack={back}
                    onFinish={next}
                  />
                )}
                {step === "journey" && (
                  <JourneyScreen
                    form={form}
                    xp={xp}
                    submitFailed={submitFailed}
                    submitBusy={submitBusy}
                    onRetry={completeCeremony}
                  />
                )}
              </div>
            </section>

            {step !== "welcome" && step !== "quiz" && step !== "agreements" && (
              <FormNav
                onBack={back}
                onNext={next}
                canAdvance={canAdvance}
                busy={evaluating}
                nextLabel={
                  evaluating
                    ? "Reading your words..."
                    : step === "story"
                      ? "See your Ceremony"
                      : "Next"
                }
                status={blockedReason || undefined}
                label={pathName ?? undefined}
                done={stepIdx === STEPS.length - 1 ? "Welcome to the river." : undefined}
              />
            )}
          </main>
        </div>
      </QuizLayoutContext.Provider>
    </CeremonyTextContext.Provider>
  );
}

/* ------------------------- Header ------------------------- */

function CeremonyHeader({
  onHome,
  name,
  pathName,
  stepIdx,
  totalSteps,
  xp,
  stepLabel,
  identityDone,
  storyDone,
  checkinDone,
  agreementsDone,
}: {
  onHome: () => void;
  name?: string | null;
  pathName?: string | null;
  stepIdx: number;
  totalSteps: number;
  xp: number;
  stepLabel: string;
  identityDone: boolean;
  storyDone: boolean;
  checkinDone: boolean;
  agreementsDone: boolean;
}) {
  const hasBadge = Boolean(name || pathName);
  const ringPct = Math.round((stepIdx / (totalSteps - 1)) * 100);
  const badges: { label: string; unlocked: boolean; icon: string }[] = [
    { label: "Identity", unlocked: identityDone, icon: "/design/badge-star.png" },
    { label: "Story", unlocked: storyDone, icon: "/design/badge-smiley.png" },
    { label: "Check-in", unlocked: checkinDone, icon: "/design/badge-tick.png" },
    { label: "Agreements", unlocked: agreementsDone, icon: "/design/badge-hoodie.png" },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onHome}
          aria-label="Ceremony-In home, return to the first step"
          className="flex shrink-0 items-center gap-3 rounded-full bg-transparent p-0 outline-none transition-transform hover:-rotate-3 hover:scale-[1.06] focus-visible:ring-2 focus-visible:ring-gold"
        >
          <img src="/design/logo-final.png" alt="" className="h-12 w-12 object-contain" />
          <div className="text-left leading-tight">
            <div className="font-mono text-[10px] tracking-[0.18em] text-[var(--step-label)] uppercase">
              AIME Imagi-Nation
            </div>
            <div className="font-display text-[22px] text-[var(--step-fg)]">Ceremony-In</div>
          </div>
        </button>
        {hasBadge && (
          <div className="animate-fade-in text-right">
            {name && <div className="font-display text-base text-[var(--step-fg)]">{name}</div>}
            {pathName && (
              <div className="font-mono text-[10px] tracking-[0.12em] text-[var(--step-fg-soft)] uppercase">
                {pathName}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-[18px] flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="inline-flex items-center gap-2.5"
          role="img"
          aria-label={`Progress: ${ringPct} percent complete, ${xp} Energy earned`}
        >
          <div
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full transition-[background] duration-500"
            style={{
              background: `conic-gradient(var(--step-highlight) ${ringPct}%, var(--step-fg-faint) 0)`,
            }}
          >
            <div className="grid h-8 w-8 place-items-center rounded-full bg-[var(--step-bg)]">
              <img src="/design/badge-star.png" alt="" className="h-3.5 w-3.5 object-contain" />
            </div>
          </div>
          <div>
            <div className="font-mono text-[13px] font-bold text-[var(--step-fg)]">{xp} Energy</div>
            <div className="font-mono text-[9px] tracking-[0.06em] text-[var(--step-label)] uppercase">
              {ringPct}% complete
            </div>
          </div>
        </div>
        <ul aria-label="Ceremony badges earned" className="flex list-none gap-1.5 p-0">
          {badges.map((b) => (
            <li
              key={b.label}
              className="grid h-[30px] w-[30px] place-items-center rounded-full border-[1.5px] border-ink bg-cream transition-[opacity,filter,transform] duration-400"
              style={{
                opacity: b.unlocked ? 1 : 0.35,
                filter: b.unlocked ? "none" : "grayscale(1)",
                transform: b.unlocked ? "scale(1)" : "scale(0.8)",
              }}
            >
              <img
                src={b.icon}
                alt={`${b.label} badge — ${b.unlocked ? "earned" : "not yet earned"}`}
                className="h-[17px] w-[17px] object-contain"
              />
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3.5">
        <div
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-valuenow={stepIdx + 1}
          aria-valuetext={`Level ${stepIdx + 1} of ${totalSteps}: ${stepLabel}`}
          className="flex items-center gap-1.5"
        >
          {STEPS.map((s, i) => (
            <div
              key={s.key}
              className="h-1.5 flex-1 rounded-full transition-colors duration-500 ease-out"
              style={{
                background:
                  i < stepIdx
                    ? "var(--step-fg)"
                    : i === stepIdx
                      ? "var(--step-highlight)"
                      : "var(--step-fg-faint)",
              }}
            />
          ))}
        </div>
        <div className="mt-2 flex justify-between font-mono text-[10px] tracking-[0.14em] text-[var(--step-fg-soft)] uppercase">
          <span>
            Level {stepIdx + 1} of {totalSteps}
          </span>
          <span className="text-[var(--step-label)]">{stepLabel}</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------- 1. Welcome ------------------------- */

function WelcomeScreen({
  golden,
  setGolden,
  onBegin,
  resumeAvailable,
  resumeStepLabel,
  resumeLevel,
  totalLevels,
  onResume,
  onDiscard,
}: {
  golden: string;
  setGolden: (v: string) => void;
  onBegin: () => void;
  resumeAvailable: boolean;
  resumeStepLabel: string;
  resumeLevel: number;
  totalLevels: number;
  onResume: () => void;
  onDiscard: () => void;
}) {
  const [open, setOpen] = useState(false);
  const text = useCeremonyText();
  // Starting fresh throws away saved answers, so it asks once before doing it.
  const [confirmingFresh, setConfirmingFresh] = useState(false);
  return (
    <div className="ceremony-card mx-auto max-w-xl p-8 sm:p-11">
      <div className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-ink px-3.5 py-1.5 font-mono text-[10px] tracking-[0.1em] text-ink uppercase">
        <span aria-hidden="true">✦</span> {text.welcomeEyebrow}
      </div>
      <h1 className="mt-5 text-[46px] leading-[0.98] text-ink">
        {highlightPhrase(text.welcomeTitle, "Ceremony-In", STEP_PALETTE[0].bg)}
      </h1>
      <p className="mt-4 max-w-md text-base leading-relaxed text-ink/65">{text.welcomeIntro}</p>

      {resumeAvailable ? (
        // Saved progress was found. Continuing is the main action and "Begin"
        // is withheld: starting over has to be a deliberate choice, never an
        // accidental click that replaces what the applicant already wrote.
        <div
          role="group"
          aria-labelledby="resume-heading"
          className="animate-fade-in mt-7 rounded-2xl border-[1.5px] border-ink/20 bg-primary-soft p-5"
        >
          <h2 id="resume-heading" className="font-display text-[22px] leading-tight text-ink">
            Welcome back.
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/75">
            Your Ceremony-In is saved on this device. You left off at{" "}
            <strong className="font-semibold text-ink">{resumeStepLabel}</strong> (level{" "}
            {resumeLevel} of {totalLevels}).
          </p>
          <div className="mt-4" aria-live="polite">
            {confirmingFresh ? (
              <>
                <p className="text-[13px] font-semibold text-ink">
                  Start fresh? This clears your saved answers on this device and can't be undone.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onDiscard}
                    className="inline-flex items-center rounded-full bg-ink px-5 py-3 text-sm font-bold text-cream transition-transform hover:scale-105 active:scale-95"
                  >
                    Yes, start fresh
                  </button>
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setConfirmingFresh(false)}
                    className="inline-flex items-center rounded-full border-[1.5px] border-ink px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-white"
                  >
                    Keep my progress
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onResume}
                  className="cer-cta inline-flex items-center gap-2 rounded-full bg-primary px-[30px] py-4 text-[15px] font-bold text-primary-foreground"
                >
                  Continue where you left off →
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingFresh(true)}
                  className="inline-flex items-center rounded-full border-[1.5px] border-ink px-[22px] py-3.5 text-sm font-semibold text-ink transition hover:bg-white"
                >
                  Start fresh
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              onClick={onBegin}
              className="cer-cta inline-flex items-center gap-2 rounded-full bg-primary px-[30px] py-4 text-[15px] font-bold text-primary-foreground"
            >
              {text.welcomeBeginLabel} →
            </button>
            <button
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-controls="golden-ticket-panel"
              className="inline-flex items-center gap-2 rounded-full border-[1.5px] border-ink px-[22px] py-3.5 text-sm font-semibold text-ink transition hover:bg-primary-soft"
            >
              <span aria-hidden="true">🎫</span> {text.goldenTicketToggleLabel}
              <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
            </button>
          </div>

          {open && (
            <div
              id="golden-ticket-panel"
              className="animate-fade-in mt-5 rounded-2xl border-[1.5px] border-gold bg-cream p-5"
            >
              <label className="block">
                <span className="block font-mono text-[10px] tracking-[0.12em] text-secondary uppercase">
                  Golden Ticket number
                </span>
                <input
                  value={golden}
                  onChange={(e) => setGolden(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 428"
                  aria-describedby="golden-ticket-help"
                  className="mt-2 w-full rounded-xl border-[1.5px] border-ink/25 bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary focus:ring-[3px] focus:ring-primary/25"
                />
              </label>
              <p id="golden-ticket-help" className="mt-2 text-xs text-ink/70">
                {text.goldenTicketHelp}
              </p>
            </div>
          )}

          <SaveNote className="mt-6 text-ink/70" />
        </>
      )}

      <div className="mt-9 flex flex-wrap gap-2.5">
        <div className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink px-3.5 py-[7px] font-mono text-[10px] tracking-[0.08em] text-ink uppercase">
          5 Visa Paths
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink px-3.5 py-[7px] font-mono text-[10px] tracking-[0.08em] text-ink uppercase">
          {STEPS.length} Ceremony Steps
        </div>
      </div>
    </div>
  );
}

/* ------------------------- 2. Visa Path ------------------------- */

function PathScreen({
  paths,
  selected,
  onSelect,
}: {
  paths: typeof PATHS;
  selected: PathId | null;
  onSelect: (p: PathId) => void;
}) {
  const [carouselIdx, setCarouselIdx] = useState(() => {
    const si = paths.findIndex((p) => p.id === selected);
    return si >= 0 ? si : Math.min(2, paths.length - 1);
  });
  const active = paths[carouselIdx];
  const atStart = carouselIdx === 0;
  const atEnd = carouselIdx === paths.length - 1;

  const setActive = (i: number) => setCarouselIdx(Math.max(0, Math.min(paths.length - 1, i)));
  const choose = (i: number) => {
    setActive(i);
    onSelect(paths[i].id);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActive(carouselIdx - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setActive(carouselIdx + 1);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActive(paths.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      choose(carouselIdx);
    }
  };

  const activeChosen = selected === active.id;

  return (
    <div>
      <div className="mx-auto max-w-xl">
        <div className="font-mono text-[11px] tracking-[0.16em] text-[var(--step-label)] uppercase">
          Choose a visa path
        </div>
        <h2 className="mt-2 text-[34px] leading-[1.02] text-[var(--step-fg)]">
          Which doorway feels most like yours?
        </h2>
        <p className="mt-2 text-[15px] text-[var(--step-fg-soft)]">
          Pick the one that fits today. You can carry more than one over time.
        </p>
      </div>

      <div className="relative mt-8">
        <div
          className="relative h-[300px] sm:h-[380px]"
          style={{ perspective: "1200px" }}
          tabIndex={0}
          role="group"
          aria-label="Visa path carousel. Click a card to choose it, or use left and right arrow keys to browse."
          onKeyDown={onKeyDown}
        >
          {paths.map((p, i) => {
            const offset = i - carouselIdx;
            const abs = Math.abs(offset);
            const scale = offset === 0 ? 1 : abs === 1 ? 0.82 : 0.66;
            const rotateY = Math.max(-30, Math.min(30, offset * -26));
            const translateX = offset * 190;
            const opacity = abs > 2 ? 0 : offset === 0 ? 1 : abs === 1 ? 0.75 : 0.42;
            const isChosen = selected === p.id;
            return (
              <button
                key={p.id}
                onClick={() => choose(i)}
                aria-label={p.name}
                aria-pressed={isChosen}
                className="absolute top-1/2 left-1/2 -ml-[136px] -mt-[167px] h-[334px] w-[272px] cursor-pointer overflow-hidden rounded-[22px] border-none bg-cream p-0 transition-[transform,opacity,box-shadow] duration-500"
                style={{
                  boxShadow: isChosen
                    ? "0 0 0 3px var(--color-gold)"
                    : "0 14px 34px -16px oklch(0.1 0.06 300 / 0.5)",
                  transform: `translateX(${translateX}px) rotateY(${rotateY}deg) scale(${scale})`,
                  opacity,
                  zIndex: 100 - abs,
                  pointerEvents: abs > 2 ? "none" : "auto",
                }}
              >
                <img
                  src={p.banner}
                  alt=""
                  className="block h-full w-full object-contain px-5 pt-14 pb-24"
                />

                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(0deg, oklch(0.1 0.05 300 / 0.92), transparent 46%)",
                  }}
                />
                <div
                  className="absolute top-3.5 left-3.5 grid h-[38px] w-[38px] place-items-center rounded-full border-2 border-ink font-mono text-xs font-bold text-ink"
                  style={{ background: p.swatch }}
                >
                  {p.mono}
                </div>
                <div className="absolute right-4 bottom-4 left-4 text-left text-[22px] leading-[1.02] text-[oklch(0.99_0.01_85)]">
                  {p.name}
                </div>
                {isChosen && (
                  <div
                    aria-hidden="true"
                    className="absolute top-3 right-3 grid h-[26px] w-[26px] place-items-center rounded-full bg-gold text-[13px] font-bold text-ink"
                  >
                    ✓
                  </div>
                )}
              </button>
            );
          })}

          <button
            onClick={() => setActive(carouselIdx - 1)}
            disabled={atStart}
            aria-label="Previous visa path"
            className="absolute top-1/2 left-0 z-[200] grid h-[38px] w-[38px] -mt-[19px] place-items-center rounded-full border-[1.5px] border-ink bg-cream text-base shadow-[0_6px_16px_-8px_oklch(0.1_0.05_300_/_0.5)] transition-transform hover:scale-[1.15] active:scale-[0.85]"
            style={{ opacity: atStart ? 0.3 : 1 }}
          >
            <span aria-hidden="true">←</span>
          </button>
          <button
            onClick={() => setActive(carouselIdx + 1)}
            disabled={atEnd}
            aria-label="Next visa path"
            className="absolute top-1/2 right-0 z-[200] grid h-[38px] w-[38px] -mt-[19px] place-items-center rounded-full border-[1.5px] border-ink bg-cream text-base shadow-[0_6px_16px_-8px_oklch(0.1_0.05_300_/_0.5)] transition-transform hover:scale-[1.15] active:scale-[0.85]"
            style={{ opacity: atEnd ? 0.3 : 1 }}
          >
            <span aria-hidden="true">→</span>
          </button>
        </div>

        <div
          className="mt-2.5 flex justify-center gap-1.5"
          role="group"
          aria-label="Jump to a visa path"
        >
          {paths.map((p, i) => (
            <button
              key={p.id}
              onClick={() => setActive(i)}
              aria-label={`Show ${p.name}`}
              aria-current={i === carouselIdx}
              className="grid h-6 min-w-6 place-items-center rounded-full border-none bg-transparent px-1 transition-transform hover:scale-y-[1.4] active:scale-[0.85]"
            >
              <span
                aria-hidden="true"
                className="block h-2 rounded-full transition-[width] duration-300"
                style={{
                  width: i === carouselIdx ? "22px" : "8px",
                  background: i === carouselIdx ? "var(--step-highlight)" : "var(--step-fg-faint)",
                }}
              />
            </button>
          ))}
        </div>

        <div className="animate-fade-in mx-auto mt-[26px] max-w-[420px] text-center">
          <div className="text-2xl text-[var(--step-fg)]">{active.fullName ?? active.name}</div>
          <div className="mt-1 font-mono text-[11px] tracking-[0.06em] text-[var(--step-label)]">
            {active.tagline}
          </div>
          <p className="mt-3.5 text-sm leading-relaxed text-[var(--step-fg-soft)]">
            {active.description}
          </p>
          <button
            onClick={() => choose(carouselIdx)}
            aria-pressed={activeChosen}
            className="mt-[18px] inline-flex items-center gap-2 rounded-full border-2 px-[26px] py-3.5 text-sm font-bold transition-transform hover:scale-105 active:scale-[0.93]"
            style={{
              borderColor: activeChosen ? "var(--color-gold)" : "var(--step-fg-soft)",
              background: activeChosen ? "var(--color-gold)" : "transparent",
              color: activeChosen ? "var(--color-ink)" : "var(--step-fg)",
            }}
          >
            {activeChosen ? `✓ ${active.name} chosen` : `Choose ${active.name}`}
          </button>
          <div className="mx-auto mt-[22px] flex flex-col gap-2.5 border-t border-[var(--step-fg-faint)] pt-4">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--step-fg-soft)]">Visa Path</span>
              <span className="font-bold text-[var(--step-fg)]">{active.name}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-[var(--step-fg-soft)]">Status</span>
              <span
                className="font-bold"
                style={{ color: activeChosen ? "var(--step-label)" : "var(--step-fg-soft)" }}
              >
                {activeChosen ? "✓ Chosen" : "Not selected yet"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------- 3a. Identity ------------------------- */

function IdentityScreen({
  form,
  setField,
  ticketError,
  onRemoveTicket,
}: {
  form: FormState;
  setField: <K extends keyof FormState>(k: K, v: FormState[K]) => void;
  ticketError: string | null;
  onRemoveTicket: () => void;
}) {
  const text = useCeremonyText();
  return (
    <div className="ceremony-card mx-auto max-w-xl p-7 sm:p-10">
      <SectionHeader
        eyebrow={text.identityEyebrow}
        title={text.identityTitle}
        subtitle={text.identitySubtitle}
      />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <Field label="First name" required>
          <input
            value={form.firstName}
            onChange={(e) => setField("firstName", e.target.value)}
            placeholder="Ada"
            autoComplete="given-name"
            className={inputCx}
          />
        </Field>
        <Field label="Last name" required>
          <input
            value={form.lastName}
            onChange={(e) => setField("lastName", e.target.value)}
            placeholder="Aroha"
            autoComplete="family-name"
            className={inputCx}
          />
        </Field>
        <Field label="Email" required>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setField("email", e.target.value)}
            placeholder="you@village.earth"
            autoComplete="email"
            className={inputCx}
          />
        </Field>
        <Field label="Mother tongue" required>
          <LanguageCombobox
            value={form.motherTongue}
            onChange={(v: string) => setField("motherTongue", v)}
          />
        </Field>
        <Field label="City" required>
          <input
            value={form.city}
            onChange={(e) => setField("city", e.target.value)}
            placeholder="Sydney"
            autoComplete="address-level2"
            className={inputCx}
          />
        </Field>
        <Field label="Country" required>
          <input
            value={form.country}
            onChange={(e) => setField("country", e.target.value)}
            placeholder="Australia"
            autoComplete="country-name"
            className={inputCx}
          />
        </Field>
      </div>
      {ticketError && (
        <div
          role="alert"
          className="mt-5 rounded-2xl border-[1.5px] border-gold bg-cream p-4 text-sm text-ink"
        >
          <p>
            <span aria-hidden="true">🎫</span> {ticketError}
          </p>
          <button
            type="button"
            onClick={onRemoveTicket}
            className="mt-2 text-xs font-semibold underline underline-offset-2"
          >
            Continue without a Golden Ticket
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------- 3a. Other languages ------------------------- */

function OtherLanguagesScreen({
  motherTongue,
  languages,
  setLanguages,
}: {
  motherTongue: string;
  languages: string[];
  setLanguages: (next: string[]) => void;
}) {
  const text = useCeremonyText();
  return (
    <div className="ceremony-card mx-auto max-w-xl p-7 sm:p-10">
      <SectionHeader
        eyebrow={text.languagesEyebrow}
        title={text.languagesTitle}
        subtitle={fillPlaceholders(text.languagesSubtitle, {
          mother_tongue: motherTongue || "your mother tongue",
        })}
      />
      <div className="mt-5">
        <OtherLanguagesPicker
          value={languages}
          onChange={setLanguages}
          motherTongue={motherTongue}
        />
      </div>
    </div>
  );
}

/* ------------------------- 3b. Story ------------------------- */

function StoryScreen({
  story,
  setStory,
  beings,
  setBeing,
  evaluating,
  error,
  onSkipEvaluation,
}: {
  story: string;
  setStory: (v: string) => void;
  beings: [Being, Being, Being, Being];
  setBeing: (i: number, patch: Partial<Being>) => void;
  evaluating: boolean;
  error: string | null;
  onSkipEvaluation: () => void;
}) {
  const text = useCeremonyText();
  const beingPlaceholders = [
    text.beingPlaceholder1,
    text.beingPlaceholder2,
    text.beingPlaceholder3,
    text.beingPlaceholder4,
  ];
  const namedCount = beings.filter((b) => b.name.trim().length > 0).length;
  return (
    <div className="ceremony-card mx-auto max-w-xl p-7 sm:p-10">
      <SectionHeader
        eyebrow={text.storyEyebrow}
        title={text.storyTitle}
        subtitle={text.storySubtitle}
      />

      <div className="mt-[18px]">
        <textarea
          value={story}
          onChange={(e) => setStory(e.target.value)}
          rows={7}
          placeholder={text.storyPlaceholder}
          disabled={evaluating}
          aria-label={text.storyTitle}
          aria-describedby="story-help"
          className="min-h-[160px] w-full resize-y rounded-[18px] border-[1.5px] border-ink/25 bg-white p-4 text-[15px] leading-relaxed text-ink outline-none transition focus:border-primary focus:ring-[3px] focus:ring-primary/25 disabled:opacity-60"
        />
        <div id="story-help" className="mt-2 flex justify-between gap-3 text-xs text-ink/70">
          <span>{text.storyHelp}</span>
          <span aria-live="polite">{story.trim().length} characters</span>
        </div>

        <div className="mt-7 rounded-[22px] bg-primary-soft p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-mono text-[10px] tracking-[0.12em] text-secondary uppercase">
                {text.beingsEyebrow}
              </div>
              <h3 className="mt-1.5 text-[21px] leading-snug text-ink">{text.beingsTitle}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-ink/60">{text.beingsIntro}</p>
            </div>
            <div
              aria-live="polite"
              className="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold"
              style={{
                background: namedCount === 4 ? "var(--color-gold)" : "oklch(0.9 0.01 85)",
                color: namedCount === 4 ? "var(--color-ink)" : "oklch(0.16 0.02 280 / 0.5)",
              }}
            >
              {namedCount} of 4 named
            </div>
          </div>

          <div className="mt-4 grid gap-2.5">
            {beings.map((b, i) => (
              <div key={i} className="rounded-2xl bg-[oklch(0.99_0.01_85)] p-3.5">
                <div className="flex items-start gap-2.5">
                  <div
                    aria-hidden="true"
                    className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full border-[1.5px] border-ink bg-gold font-mono text-[11px] font-bold text-ink"
                  >
                    {i + 1}
                  </div>
                  <p id={`being-${i}-desc`} className="text-[13px] leading-relaxed text-ink/80">
                    {BEING_DESCRIPTIONS[i]}
                  </p>
                </div>
                <input
                  value={b.name}
                  onChange={(e) => setBeing(i, { name: e.target.value })}
                  placeholder={beingPlaceholders[i]}
                  disabled={evaluating}
                  aria-label={`Being ${i + 1} of 4: name`}
                  aria-describedby={`being-${i}-desc`}
                  className="mt-2.5 w-full rounded-[10px] border border-ink/20 bg-white px-3 py-2 text-[13px] text-ink outline-none disabled:opacity-60"
                />
                <input
                  value={b.note}
                  onChange={(e) => setBeing(i, { note: e.target.value })}
                  placeholder={text.beingNotePlaceholder}
                  disabled={evaluating}
                  aria-label={`Being ${i + 1} of 4: why they walk with you (optional)`}
                  className="mt-2 w-full border-none bg-transparent px-3 py-1 text-xs text-ink/80 outline-none disabled:opacity-60"
                />
              </div>
            ))}
          </div>
        </div>

        {evaluating && (
          <div className="animate-fade-in mt-4 inline-flex items-center gap-2 rounded-full bg-primary-soft px-4 py-2 text-sm text-secondary">
            <Loader2 className="h-4 w-4 animate-spin" />
            Reading your words...
          </div>
        )}
        {error && !evaluating && error === "GEMINI_UNAVAILABLE" && (
          <div className="animate-fade-in mt-4 flex flex-col gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between">
            <span>
              The AI reviewer is temporarily overloaded. You can try again, or skip ahead and let a
              mentor review your reflection by hand.
            </span>
            <button
              type="button"
              onClick={onSkipEvaluation}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-cream px-[18px] py-2.5 text-sm font-semibold text-ink transition hover:bg-primary-soft"
            >
              Skip and continue
            </button>
          </div>
        )}
        {error && !evaluating && error !== "GEMINI_UNAVAILABLE" && (
          <div className="animate-fade-in mt-4 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------- 4. Result ------------------------- */

function ResultScreen({
  paths,
  form,
  evaluation,
}: {
  paths: typeof PATHS;
  form: FormState;
  evaluation: EvaluationResult | null;
}) {
  const [open, setOpen] = useState(false);
  const path = paths.find((p) => p.id === form.path);
  const first = form.firstName.trim() || "friend";

  const verdict = evaluation?.verdict ?? "yellow";

  const text = useCeremonyText();
  const golden = Boolean(form.goldenTicket.trim());

  // Copy comes from Ceremony text; the AI's own feedback, when there is
  // some, takes the place of the fallback message.
  const theme =
    verdict === "green"
      ? {
          Icon: ShieldCheck,
          badge: text.verdictGreenBadge,
          badgeCx: "bg-[oklch(0.88_0.1_155)] text-[oklch(0.3_0.1_155)]",
          ring: "border-[oklch(0.7_0.14_155)]",
          title: withFirstName(text.verdictGreenTitle, first, "text-primary"),
          body: evaluation?.reason ?? text.verdictGreenMessage,
        }
      : verdict === "yellow"
        ? {
            Icon: ShieldQuestion,
            badge: golden ? text.verdictGoldenTicketBadge : text.verdictYellowBadge,
            badgeCx: "bg-[oklch(0.9_0.08_90)] text-[oklch(0.4_0.1_60)]",
            ring: "border-gold",
            title: withFirstName(
              golden ? text.verdictGoldenTicketTitle : text.verdictYellowTitle,
              first,
              "text-primary",
            ),
            body:
              evaluation?.reason ??
              (golden ? text.verdictGoldenTicketMessage : text.verdictYellowMessage),
          }
        : verdict === "red_flag"
          ? {
              Icon: ShieldAlert,
              badge: text.verdictRedFlagBadge,
              badgeCx: "bg-[oklch(0.9_0.06_30)] text-[oklch(0.45_0.15_25)]",
              ring: "border-[oklch(0.65_0.18_30)]",
              title: withFirstName(text.verdictRedFlagTitle, first, "text-primary"),
              body: evaluation?.reason ?? text.verdictRedFlagMessage,
            }
          : {
              Icon: ShieldAlert,
              badge: text.verdictRedBlockBadge,
              badgeCx: "bg-destructive/15 text-destructive",
              ring: "border-destructive/40",
              title: withFirstName(text.verdictRedBlockTitle, first, "text-destructive"),
              body: evaluation?.reason ?? text.verdictRedBlockMessage,
            };

  const Icon = theme.Icon;

  return (
    <div className={`ceremony-card mx-auto max-w-xl border-[3px] p-8 sm:p-11 ${theme.ring}`}>
      <div
        className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-bold ${theme.badgeCx}`}
      >
        <Icon className="h-4 w-4" />
        {theme.badge}
      </div>
      <h2 className="mt-4.5 text-[38px] leading-[1.02] text-ink">{theme.title}</h2>
      {evaluation?.headline && (
        <p className="mt-3.5 text-lg text-secondary">{evaluation.headline}</p>
      )}
      <p className="mt-3.5 max-w-md text-[15px] leading-relaxed text-ink/78">{theme.body}</p>

      {verdict !== "red_block" && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Tag>Path: {path?.name ?? "Chosen with care"}</Tag>
          {form.motherTongue && (
            <Tag>Speaks: {[form.motherTongue, ...form.otherLanguages].join(", ")}</Tag>
          )}
          {(form.city || form.country) && (
            <Tag>From: {[form.city, form.country].filter(Boolean).join(", ")}</Tag>
          )}
          {form.goldenTicket && <Tag>🎫 Golden Ticket honoured</Tag>}
        </div>
      )}

      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="result-details-panel"
        className="mt-6 inline-flex items-center gap-1.5 text-[13px] font-semibold text-secondary"
      >
        {open ? "Hide details" : "View details"}
        <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          id="result-details-panel"
          className="animate-fade-in mt-3.5 rounded-[18px] bg-[oklch(0.99_0.01_85)] p-5 text-[13px]"
        >
          <dl className="grid gap-2.5 sm:grid-cols-2">
            <Detail k="Name" v={`${form.firstName} ${form.lastName}`.trim()} />
            <Detail k="Email" v={form.email} />
            <Detail k="Mother tongue" v={form.motherTongue} />
            {form.otherLanguages.length > 0 && (
              <Detail k="Other languages" v={form.otherLanguages.join(", ")} />
            )}
            <Detail k="City" v={form.city} />
            <Detail k="Country" v={form.country} />
            <Detail k="Visa Path" v={path?.name ?? ""} />
            <Detail k="Golden Ticket" v={form.goldenTicket} />
            <Detail k="Review verdict" v={verdict} />
          </dl>
          <div className="mt-3">
            <div className="text-[11px] tracking-wider text-ink/60 uppercase">
              Four beings you brought
            </div>
            <ul className="mt-1 space-y-1">
              {form.beings.map((b, i) => (
                <li key={i} className="text-ink">
                  {i + 1}. {b.name || <span className="text-ink/50">(unnamed)</span>}
                  {b.note && <span className="text-ink/60">: {b.note}</span>}
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-3">
            <div className="text-[11px] tracking-wider text-ink/60 uppercase">Your reflection</div>
            <p className="mt-1 whitespace-pre-wrap text-ink">{form.story}</p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------- 5. Journey ------------------------- */

function JourneyScreen({
  form,
  xp,
  submitFailed,
  submitBusy,
  onRetry,
}: {
  form: FormState;
  xp: number;
  /** True while Airtable has not received the finished ceremony. */
  submitFailed: boolean;
  submitBusy: boolean;
  onRetry: () => Promise<void>;
}) {
  const hasGolden = !!form.goldenTicket.trim();
  const text = useCeremonyText();
  // Stages, their order and who each is open to come from Ceremony text.
  const stages = text.riverRunStages.map((s) => ({
    title: s.title,
    note: s.note,
    state:
      s.unlock === "done"
        ? ("done" as const)
        : s.unlock === "open" || (s.unlock === "golden_ticket" && hasGolden)
          ? ("unlocked" as const)
          : ("locked" as const),
  }));
  const openCount = stages.filter((s) => s.state !== "locked").length;
  const waitingCount = stages.length - openCount;
  const confetti = [
    { icon: "/design/badge-star.png", left: "6%", w: 20, dur: "1.9s", delay: "0s" },
    { icon: "/design/badge-tick.png", left: "22%", w: 16, dur: "2.2s", delay: "0.15s" },
    { icon: "/design/badge-star.png", left: "40%", w: 14, dur: "1.7s", delay: "0.3s" },
    { icon: "/design/badge-smiley.png", left: "58%", w: 18, dur: "2.4s", delay: "0.05s" },
    { icon: "/design/badge-tick.png", left: "75%", w: 16, dur: "2s", delay: "0.25s" },
    { icon: "/design/badge-star.png", left: "90%", w: 18, dur: "2.1s", delay: "0.1s" },
  ];

  return (
    <div>
      {submitFailed && (
        <div
          role="alert"
          className="mx-auto mb-5 max-w-xl rounded-2xl border-[1.5px] border-gold bg-cream p-5"
        >
          <div className="text-sm font-semibold text-ink">
            We couldn't send your ceremony just now.
          </div>
          <p className="mt-1 text-[13px] leading-relaxed text-ink/75">
            Your answers are still saved on this device, so nothing is lost. Please try again. If it
            keeps failing, come back later and continue from the Welcome screen.
          </p>
          <button
            type="button"
            onClick={() => void onRetry()}
            disabled={submitBusy}
            className="mt-3 inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 font-mono text-[11px] font-bold tracking-[0.12em] text-cream uppercase transition-transform hover:scale-105 active:scale-95 disabled:opacity-60"
          >
            {submitBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Try again
          </button>
        </div>
      )}
      <div className="ceremony-card relative mx-auto max-w-xl p-7 sm:p-10">
        <img
          src="/design/passport.png"
          alt=""
          className="absolute -top-6 right-6 w-[72px] rotate-6 drop-shadow-[0_12px_20px_oklch(0.1_0.05_300_/_0.4)]"
        />
        <div className="inline-flex rounded-full border-[1.5px] border-ink/70 px-3.5 py-1 font-mono text-[10px] tracking-[0.14em] text-ink/80 uppercase">
          {text.riverRunBadge}
        </div>
        <h2 className="mt-4 text-[38px] leading-[1.02] text-ink">{text.riverRunTitle}</h2>
        <p className="mt-3 max-w-md font-mono text-[13px] leading-relaxed text-ink/80">
          {fillPlaceholders(text.riverRunIntro, { steps: String(STEPS.length) })}
        </p>
        <ul className="mt-5 flex list-none flex-wrap gap-2 p-0" aria-label="Your River Run so far">
          <JourneyChip>+{xp} Energy earned</JourneyChip>
          <JourneyChip>{openCount} stages open</JourneyChip>
          <JourneyChip>{waitingCount} still waiting</JourneyChip>
        </ul>
      </div>

      <div aria-hidden="true" className="relative mx-auto h-0 max-w-xl overflow-visible">
        {confetti.map((c, i) => (
          <img
            key={i}
            src={c.icon}
            alt=""
            className="absolute -top-1.5"
            style={{
              left: c.left,
              width: c.w,
              animation: `confettiFall ${c.dur} ease-in ${c.delay} both`,
            }}
          />
        ))}
      </div>

      <div className="mx-auto mt-8 max-w-xl font-mono text-[11px] tracking-[0.16em] text-[var(--step-label)] uppercase">
        {text.riverRunListHeading}
      </div>
      <ol aria-label="River Run stages" className="mx-auto mt-3 grid max-w-xl list-none gap-3 p-0">
        {stages.map((s, i) => {
          const done = s.state === "done";
          const unlocked = s.state === "unlocked";
          return (
            <li
              key={`${i}-${s.title}`}
              className="rounded-[20px] bg-cream p-5 transition-transform hover:translate-x-[3px]"
              style={{ opacity: done || unlocked ? 1 : 0.72 }}
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-[19px] leading-tight font-normal text-ink">{s.title}</h3>
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 font-mono text-[10px] font-bold tracking-[0.1em] uppercase"
                  style={{
                    background: done
                      ? "var(--color-ink)"
                      : unlocked
                        ? "#2D712A"
                        : "oklch(0.16 0.02 280 / 0.1)",
                    color: done || unlocked ? "var(--color-cream)" : "oklch(0.16 0.02 280 / 0.65)",
                  }}
                >
                  {!done && !unlocked && <Lock className="h-3 w-3" aria-hidden="true" />}
                  {done ? "Completed" : unlocked ? "Unlocked" : "Locked"}
                </span>
              </div>
              <p className="mt-1 text-[13px] text-ink/75">{s.note}</p>
              {unlocked && (
                <button
                  aria-label={`Begin the ${s.title} stage`}
                  className="mt-3 rounded-full bg-ink px-4 py-2 font-mono text-[11px] font-bold tracking-[0.12em] text-cream uppercase transition-transform hover:scale-105 active:scale-95"
                >
                  {text.riverRunBeginLabel} →
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function JourneyChip({ children }: { children: React.ReactNode }) {
  return (
    <li className="rounded-full border-[1.5px] border-ink/60 px-3 py-1.5 font-mono text-[11px] text-ink">
      {children}
    </li>
  );
}

/* ------------------------- Shared bits ------------------------- */

const inputCx =
  "w-full rounded-xl border-[1.5px] border-ink/25 bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary focus:ring-[3px] focus:ring-primary/25";

function Field({
  label,
  children,
  className = "",
  required = false,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  required?: boolean;
}) {
  return (
    <label className={`block ${className}`}>
      <div className="mb-1.5 font-mono text-[10px] tracking-[0.1em] text-secondary uppercase">
        {label}
        {required && <span className="ml-1 text-destructive">*</span>}
      </div>
      {children}
    </label>
  );
}

function SectionHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string | string[];
}) {
  // A blank line in the text (e.g. CMS copy) starts a new paragraph.
  const paragraphs = (Array.isArray(subtitle) ? subtitle : (subtitle ?? "").split(/\n\s*\n/))
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <div>
      <div className="font-mono text-[11px] tracking-[0.16em] text-secondary uppercase">
        {eyebrow}
      </div>
      <h2 className="mt-2 text-[30px] leading-tight text-ink">{title}</h2>
      {paragraphs.map((text, i) => (
        <p key={i} className={`${i === 0 ? "mt-1.5" : "mt-3"} text-sm text-ink/75`}>
          {text}
        </p>
      ))}
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-3.5 py-1.5 text-xs font-semibold text-secondary">
      {children}
    </span>
  );
}

function Detail({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-[9px] tracking-wider text-ink/62 uppercase">{k}</dt>
      <dd className="mt-0.5 text-ink">{v || "not shared"}</dd>
    </div>
  );
}

import { createContext, useContext } from "react";
import { DEFAULT_QUIZ_LAYOUT, type QuizLayout } from "./quiz.pages";

/** The Relational Check-in as laid out for this visit, provided once at the top of the wizard. */
export const QuizLayoutContext = createContext<QuizLayout>(DEFAULT_QUIZ_LAYOUT);

export function useQuizLayout(): QuizLayout {
  return useContext(QuizLayoutContext);
}

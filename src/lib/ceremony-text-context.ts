import { createContext, useContext } from "react";
import { DEFAULT_CEREMONY_TEXT, type CeremonyText } from "./ceremony-text";

/** The current screen copy, provided once at the top of the wizard. */
export const CeremonyTextContext = createContext<CeremonyText>(DEFAULT_CEREMONY_TEXT);

export function useCeremonyText(): CeremonyText {
  return useContext(CeremonyTextContext);
}

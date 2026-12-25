import { MAX_CAPTION_CHARS } from "./types";

// Transcription automatique des sous-titres façon Canva, incluse sans mur
// payant : dictée vocale du navigateur (Web Speech API) quand l'appareil la
// propose, en français ou en anglais. Aucune clé, aucun envoi par Marka :
// la reconnaissance est celle du navigateur de l'utilisateur, dite en clair
// dans le panneau. Le texte transcrit reste un sous-titre ordinaire, borné
// à 240 caractères comme le serveur, corrigeable au clavier et annulable.

export type DictationLang = "fr" | "en";

export const DICTATION_LOCALES: Record<DictationLang, string> = {
  fr: "fr-FR",
  en: "en-US",
};

/** Nettoie un fragment transcrit : espaces resserrés, rien d'inventé. */
export function cleanTranscript(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Ajoute un fragment dicté au sous-titre existant sans dépasser la borne
 * serveur. Une espace sépare les fragments, la première lettre d'un
 * sous-titre vide est mise en capitale. Retourne le texte inchangé si le
 * fragment est vide ou si la borne est déjà atteinte.
 */
export function appendDictation(existing: string, fragment: string): string {
  const clean = cleanTranscript(fragment);
  if (!clean) return existing.slice(0, MAX_CAPTION_CHARS);
  const base = existing.replace(/\s+/g, " ").trimEnd();
  const joined = base ? `${base} ${clean}` : clean.charAt(0).toUpperCase() + clean.slice(1);
  return joined.slice(0, MAX_CAPTION_CHARS);
}

interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  isFinal: boolean;
  0: RecognitionAlternative;
  length: number;
}
export interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [index: number]: RecognitionResult };
}
export interface RecognitionErrorEvent {
  error: string;
}
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecognitionCtor = new () => SpeechRecognitionLike;

/** Constructeur de reconnaissance vocale du navigateur, ou null si absent. */
export function speechRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function dictationSupported(): boolean {
  return speechRecognitionCtor() !== null;
}

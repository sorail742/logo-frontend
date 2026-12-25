import { MAX_VOICE_CHARS, type DesignDoc, type DesignPage, type PageVoice } from "./types";
import { pageDuration } from "./video";

// Voix de synthèse façon Canva, incluse sans mur payant : le texte réel écrit
// par l'utilisateur sur une page est lu par la voix de son appareil
// (speechSynthesis du navigateur, aucune clé, aucun envoi réseau). Jouée en
// présentation, écoutable dans le panneau Audio, script joint aux exports.
// Honnête : le navigateur ne permet pas de capturer cette voix dans le fichier
// vidéo monté, elle n'y est donc pas prétendue.

const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** Voix de synthèse réglée d'une page, bornée comme le serveur, ou null si vide. */
export function pageVoice(page: DesignPage): PageVoice | null {
  const text = page.voice?.text?.replace(/\s+/g, " ").trim().slice(0, MAX_VOICE_CHARS);
  if (!text || !page.voice) return null;
  return {
    text,
    lang: page.voice.lang === "en" ? "en" : "fr",
    rate: clamp(page.voice.rate, 0.5, 1.5, 1),
    pitch: clamp(page.voice.pitch, 0.5, 1.5, 1),
  };
}

/**
 * Durée estimée de lecture en secondes : environ 150 mots par minute à
 * vitesse 1, ajustée par la vitesse choisie. Estimation annoncée comme telle,
 * jamais une durée mesurée.
 */
export function estimateVoiceSec(voice: PageVoice): number {
  const words = voice.text.split(/\s+/).filter(Boolean).length;
  if (!words) return 0;
  return Math.max(1, Math.round((words / (150 * voice.rate)) * 60 * 10) / 10);
}

/** Vrai si au moins une page choisie porte une voix de synthèse. */
export function hasPageVoice(doc: DesignDoc, pages: number[]): boolean {
  return pages.some((i) => doc.pages[i] && pageVoice(doc.pages[i]!));
}

/**
 * Script des voix de synthèse des pages choisies, calé sur les durées réelles
 * de la timeline, joint aux exports ZIP pour relire ou enregistrer ailleurs.
 */
export function voiceScript(doc: DesignDoc, pages: number[]): string {
  const lines: string[] = [];
  let at = 0;
  for (const i of pages) {
    const page = doc.pages[i];
    if (!page) continue;
    const duration = pageDuration(page);
    const voice = pageVoice(page);
    if (voice) {
      lines.push(
        `Page ${i + 1} (${at.toFixed(1)} s à ${(at + duration).toFixed(1)} s, ${voice.lang === "fr" ? "français" : "anglais"}, vitesse ${voice.rate.toFixed(2)}, hauteur ${voice.pitch.toFixed(2)}, lecture estimée ${estimateVoiceSec(voice).toFixed(1)} s) : ${voice.text}`,
      );
    }
    at += duration;
  }
  return lines.length ? `${lines.join("\n")}\n` : "";
}

/** Vrai si l'appareil sait lire à voix haute. */
export function voiceSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
}

/** Arrête toute lecture de voix de synthèse en cours. */
export function stopVoice(): void {
  if (voiceSupported()) window.speechSynthesis.cancel();
}

/**
 * Lit la voix d'une page avec la voix de l'appareil dans la langue choisie
 * quand elle existe. Retourne faux si l'appareil ne sait pas lire.
 */
export function speakVoice(voice: PageVoice, onEnd?: () => void): boolean {
  if (!voiceSupported()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(voice.text);
  utterance.lang = voice.lang === "fr" ? "fr-FR" : "en-US";
  utterance.rate = voice.rate;
  utterance.pitch = voice.pitch;
  const match = synth.getVoices().find((candidate) => candidate.lang.toLowerCase().startsWith(voice.lang));
  if (match) utterance.voice = match;
  if (onEnd) {
    utterance.onend = onEnd;
    utterance.onerror = onEnd;
  }
  synth.speak(utterance);
  return true;
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import type { StudioPresencePeer } from "@/lib/api/contract";

// Collaboration temps réel du Studio (logique Canva, incluse sans mur payant) :
// présence des membres de l'espace, curseurs multi-utilisateurs sur le canevas,
// annonce quand un autre membre enregistre. La co-édition simultanée du même
// élément (fusion de conflits) n'est pas prétendue : si on a des modifications
// non enregistrées, l'éditeur le dit et laisse choisir, rien n'est écrasé en silence.

const HEARTBEAT_MS = 5000;
const CURSOR_MS = 100;
const PEER_TTL_MS = 20_000;

export interface StudioPresence {
  /** Autres sessions présentes (soi-même exclu), fraîches seulement. */
  peers: StudioPresencePeer[];
  /** Identifiant de session de cet onglet, joint aux sauvegardes. */
  sessionId: string;
  /** Signale le curseur (coordonnées page), borné à un envoi par 100 ms. */
  reportCursor(point: { x: number; y: number } | null): void;
}

export function useStudioPresence(
  sdid: string,
  pageIndex: number,
  selectionCount: number,
  onRemoteSaved: (name: string) => void,
): StudioPresence {
  const [sessionId] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `s-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
  );
  const [peersByKey, setPeersByKey] = useState<Map<string, StudioPresencePeer>>(new Map());
  const [meKey, setMeKey] = useState<string | null>(null);
  const cursor = useRef<{ x: number; y: number } | null>(null);
  const lastSent = useRef(0);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef({ pageIndex, selectionCount });
  const savedRef = useRef(onRemoteSaved);
  useEffect(() => {
    stateRef.current = { pageIndex, selectionCount };
    savedRef.current = onRemoteSaved;
  });

  const send = useCallback(async () => {
    lastSent.current = Date.now();
    try {
      const { me, peers } = await api.studio.presence(sdid, {
        sessionId,
        pageIndex: stateRef.current.pageIndex,
        cursor: cursor.current,
        selectionCount: stateRef.current.selectionCount,
      });
      setMeKey(`${me.userId}:${me.sessionId}`);
      setPeersByKey((previous) => {
        const next = new Map(previous);
        for (const peer of peers) next.set(`${peer.userId}:${peer.sessionId}`, peer);
        return next;
      });
    } catch {
      // Présence best-effort : un échec réseau ne bloque jamais l'édition,
      // le prochain battement de cœur réessaie.
    }
  }, [sdid, sessionId]);

  // Flux temps réel + battement de cœur + départ propre.
  useEffect(() => {
    const unsubscribe = api.studio.presenceEvents(sdid, (event) => {
      if (event.kind === "roster") {
        // Fusion, pas remplacement : en multi-instance le roster d'une instance
        // ne contient pas les pairs des autres, arrivés par événements peer.
        // L'expiration locale (20 s) retire les silencieux.
        setPeersByKey((previous) => {
          const next = new Map(previous);
          for (const peer of event.peers) next.set(`${peer.userId}:${peer.sessionId}`, peer);
          return next;
        });
      } else if (event.kind === "peer") {
        setPeersByKey((previous) => new Map(previous).set(`${event.peer.userId}:${event.peer.sessionId}`, event.peer));
      } else if (event.kind === "leave") {
        setPeersByKey((previous) => {
          const next = new Map(previous);
          next.delete(`${event.userId}:${event.sessionId}`);
          return next;
        });
      } else if (event.kind === "saved") {
        if (event.sessionId !== sessionId) savedRef.current(event.name);
      }
    });
    void send();
    const heartbeat = setInterval(() => {
      void send();
      // Les pairs silencieux depuis trop longtemps disparaissent de l'écran.
      const now = Date.now();
      setPeersByKey((previous) => {
        const fresh = [...previous.entries()].filter(([, peer]) => now - peer.updatedAt < PEER_TTL_MS);
        return fresh.length === previous.size ? previous : new Map(fresh);
      });
    }, HEARTBEAT_MS);
    return () => {
      unsubscribe();
      clearInterval(heartbeat);
      if (pendingTimer.current) clearTimeout(pendingTimer.current);
      void api.studio.leavePresence(sdid, sessionId).catch(() => undefined);
    };
  }, [sdid, sessionId, send]);

  // Page ou sélection changée : le signaler sans attendre le battement.
  useEffect(() => {
    const timer = setTimeout(() => void send(), 250);
    return () => clearTimeout(timer);
  }, [pageIndex, selectionCount, send]);

  const reportCursor = useCallback(
    (point: { x: number; y: number } | null) => {
      const previous = cursor.current;
      if (point && previous && Math.abs(point.x - previous.x) < 1 && Math.abs(point.y - previous.y) < 1) return;
      cursor.current = point;
      const wait = CURSOR_MS - (Date.now() - lastSent.current);
      if (wait <= 0) {
        void send();
      } else if (!pendingTimer.current) {
        pendingTimer.current = setTimeout(() => {
          pendingTimer.current = null;
          void send();
        }, wait);
      }
    },
    [send],
  );

  const peers = useMemo(
    () =>
      [...peersByKey.values()]
        .filter((peer) => `${peer.userId}:${peer.sessionId}` !== meKey)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [peersByKey, meKey],
  );

  return { peers, sessionId, reportCursor };
}

/** Initiales lisibles d'un nom réel (jamais inventé). */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0]![0]! + (parts.length > 1 ? parts[parts.length - 1]![0]! : "")).toLocaleUpperCase("fr");
}

/** Pile d'avatars des membres présents, fond propre, anneau à leur couleur de curseur. */
export function PresenceAvatars({ peers }: Readonly<{ peers: StudioPresencePeer[] }>) {
  const t = useTranslations("studio.presence");
  if (!peers.length) return null;
  const shown = peers.slice(0, 5);
  return (
    <div className="flex items-center" role="status" aria-label={t("here", { count: peers.length })}>
      {shown.map((peer) => (
        <span
          key={`${peer.userId}:${peer.sessionId}`}
          title={t("onPage", { name: peer.name, page: peer.pageIndex + 1 })}
          className="-ml-1.5 flex size-9 items-center justify-center rounded-full border-2 bg-white text-xs font-black shadow-sm first:ml-0"
          style={{ borderColor: peer.color, color: peer.color }}
        >
          {initials(peer.name)}
        </span>
      ))}
      {peers.length > shown.length && (
        <span className="-ml-1.5 flex size-9 items-center justify-center rounded-full border-2 border-emerald-700 bg-white text-xs font-black text-emerald-800 shadow-sm">
          +{peers.length - shown.length}
        </span>
      )}
      <span className="ml-2 hidden text-sm font-semibold text-muted-foreground xl:inline">{t("here", { count: peers.length })}</span>
    </div>
  );
}

"use client";

import { useEffect, useRef } from "react";

/**
 * Couche motion du grand accueil, inspirée des logiques Active Theory
 * (scène immersive, curseur magnétique), Lusion (particules douces,
 * profondeur) et Rive (micro-interactions), sans copier aucun design.
 * Léger pour les téléphones modestes : canvas borné, transform/opacity,
 * tout s'arrête hors écran, onglet caché ou prefers-reduced-motion.
 * Sans JavaScript, la page reste entièrement visible et utilisable.
 */
export function HomeMotion() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;
    const fine = window.matchMedia("(pointer: fine)").matches;
    const cleanups: Array<() => void> = [];

    /* ── Particules douces du hero (Lusion, en très léger) ── */
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      let width = 0;
      let height = 0;
      let raf = 0;
      let running = true;
      const pointer = { x: -9999, y: -9999 };
      const count = window.innerWidth < 640 ? 18 : 38;
      const dots = Array.from({ length: count }, (_, i) => ({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 2.4,
        vx: (Math.random() - 0.5) * 0.00035,
        vy: -0.0002 - Math.random() * 0.00045,
        amber: i % 3 === 0,
        phase: Math.random() * Math.PI * 2,
      }));
      const resize = () => {
        const rect = canvas.getBoundingClientRect();
        width = rect.width;
        height = rect.height;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      const draw = (now: number) => {
        if (!running) return;
        ctx.clearRect(0, 0, width, height);
        for (const d of dots) {
          d.x += d.vx + Math.sin(now / 1600 + d.phase) * 0.00012;
          d.y += d.vy;
          if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
          if (d.x < -0.02) d.x = 1.02;
          if (d.x > 1.02) d.x = -0.02;
          const px = d.x * width;
          const py = d.y * height;
          const dx = px - pointer.x;
          const dy = py - pointer.y;
          const dist = Math.hypot(dx, dy);
          const push = dist < 110 && dist > 0 ? (110 - dist) / 110 : 0;
          const alpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(now / 900 + d.phase));
          ctx.beginPath();
          ctx.arc(px + (dx / (dist || 1)) * push * 14, py + (dy / (dist || 1)) * push * 14, d.r + push * 1.6, 0, Math.PI * 2);
          ctx.fillStyle = d.amber ? `rgba(233,164,0,${alpha})` : `rgba(21,128,61,${alpha})`;
          ctx.fill();
        }
        raf = requestAnimationFrame(draw);
      };
      const onPointer = (e: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        pointer.x = e.clientX - rect.left;
        pointer.y = e.clientY - rect.top;
      };
      const visibility = () => {
        running = !document.hidden;
        if (running) raf = requestAnimationFrame(draw);
        else cancelAnimationFrame(raf);
      };
      const io = new IntersectionObserver(([entry]) => {
        const was = running;
        running = Boolean(entry?.isIntersecting) && !document.hidden;
        if (running && !was) raf = requestAnimationFrame(draw);
        if (!running) cancelAnimationFrame(raf);
      });
      resize();
      io.observe(canvas);
      raf = requestAnimationFrame(draw);
      window.addEventListener("resize", resize);
      document.addEventListener("visibilitychange", visibility);
      if (fine) window.addEventListener("pointermove", onPointer, { passive: true });
      cleanups.push(() => {
        cancelAnimationFrame(raf);
        io.disconnect();
        window.removeEventListener("resize", resize);
        document.removeEventListener("visibilitychange", visibility);
        window.removeEventListener("pointermove", onPointer);
      });
    }

    /* ── Boutons magnétiques à halo (Active Theory) ── */
    if (fine) {
      document.querySelectorAll<HTMLElement>("[data-magnetic]").forEach((el) => {
        const move = (e: PointerEvent) => {
          const rect = el.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          el.style.setProperty("--mx", `${x}px`);
          el.style.setProperty("--my", `${y}px`);
          el.style.transform = `translate(${(x - rect.width / 2) * 0.14}px, ${(y - rect.height / 2) * 0.22 - 2}px)`;
        };
        const leave = () => { el.style.transform = ""; };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerleave", leave);
        cleanups.push(() => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerleave", leave);
          el.style.transform = "";
        });
      });

      /* ── Parallaxe douce du hero au curseur (profondeur Lusion) ── */
      const stage = document.querySelector<HTMLElement>("[data-hero-stage]");
      if (stage) {
        const layers = stage.querySelectorAll<HTMLElement>("[data-depth]");
        let raf = 0;
        const move = (e: PointerEvent) => {
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(() => {
            const rect = stage.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / rect.width - 0.5;
            const ny = (e.clientY - rect.top) / rect.height - 0.5;
            layers.forEach((layer) => {
              const depth = Number(layer.dataset.depth ?? 0);
              layer.style.transform = `translate3d(${nx * depth}px, ${ny * depth}px, 0)`;
            });
          });
        };
        const leave = () => layers.forEach((layer) => { layer.style.transform = ""; });
        stage.addEventListener("pointermove", move);
        stage.addEventListener("pointerleave", leave);
        cleanups.push(() => {
          cancelAnimationFrame(raf);
          stage.removeEventListener("pointermove", move);
          stage.removeEventListener("pointerleave", leave);
          leave();
        });
      }
    }

    return () => cleanups.forEach((fn) => fn());
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 size-full opacity-70"
    />
  );
}

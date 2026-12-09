"use client";

import { useCallback, useEffect, useState } from "react";

function currentTheme(): "dark" | "light" {
  const stamped = document.documentElement.getAttribute("data-theme");
  if (stamped === "dark" || stamped === "light") return stamped;
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

export default function ThemeToggle() {
  const [label, setLabel] = useState("Toggle color theme");

  useEffect(() => {
    setLabel(
      `Switch to ${currentTheme() === "dark" ? "light" : "dark"} theme`,
    );
  }, []);

  const toggle = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    const root = document.documentElement;
    const apply = () => root.setAttribute("data-theme", next);
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (doc.startViewTransition && !calm) {
      /* the new theme spreads out from where the button was pressed (see globals.css) */
      const x = e.clientX || window.innerWidth - 40, y = e.clientY || 40;
      root.style.setProperty("--ink-x", `${x}px`);
      root.style.setProperty("--ink-y", `${y}px`);
      doc.startViewTransition(apply);
    } else {
      apply();
    }
    try {
      localStorage.setItem("sm-theme", next);
    } catch {
      /* storage unavailable — theme still applies for this visit */
    }
    setLabel(`Switch to ${next === "dark" ? "light" : "dark"} theme`);
  }, []);

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      className="flex h-[38px] w-[38px] items-center justify-center rounded-full border border-line text-[16px] text-ink hover:border-accent hover:text-accent"
    >
      ◐
    </button>
  );
}

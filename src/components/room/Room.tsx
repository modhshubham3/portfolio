"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EXPERIENCE_BREAKDOWN, EXPERIENCE_LABEL } from "../lib/experience";
import type { Mood, SceneApi, Spot } from "./scene";

/* The 3D room page. The scene itself lives in scene.ts; this file is the HTML on top:
   header, markers over clickable objects, the tooltip, and the panel each object opens.
   Everything here is also on the text portfolio at /, which the header links to. */

const PLACE = "Ahmedabad, India";

const LABELS: Record<Spot, string> = {
  projects: "Projects",
  about: "About me",
  experience: "Experience",
  education: "Education",
  stack: "My stack",
  contact: "Contact",
  view: "The view",
};

const PROJECTS = [
  { name: "AVLS: Vehicle Tracking Platform", tag: "Live · ~700 buses", body: "The live map a transport authority runs its fleet on: positions, trips, ETAs and incidents, refreshed with every ~10-second GPS packet. Geofence stop detection, route replay, a control-room alert panel." },
  { name: "GPS Device Ingestion Pipeline", tag: "~6M packets a day", body: "TCP listeners that take in raw GPS packets from the bus devices, parse them and push them through Kafka to the services that need them." },
  { name: "Emergency Panic Alert System", tag: "Passenger safety", body: "Panic button events from the buses reach the control room within seconds, with the bus, route and location." },
  { name: "Masters & Passenger Systems", tag: "Core data", body: "Routes, stops, schedules and fleet masters that every other module reads from." },
  { name: "OPRS: Online Passenger Revenue System", tag: "Ticketing", body: "Revenue and ticketing data for the transport authority, reconciled and reported." },
];

const STACK: [string, string[]][] = [
  ["Languages", ["C#", "TypeScript", "JavaScript", "SQL"]],
  ["Backend", ["ASP.NET Core", "Web API", "EF Core", "SignalR", "TCP sockets"]],
  ["Data", ["PostgreSQL", "Kafka", "Redis", "Tile38", "MongoDB"]],
  ["Frontend", ["Angular", "Kendo UI", "Google Maps API"]],
  ["Ops", ["Linux", "Docker", "Google Cloud", "Kibana", "Git"]],
];

function Chip({ children }: { children: ReactNode }) {
  return <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[12px] font-medium text-white/80">{children}</span>;
}

function PanelBody({ spot }: { spot: Spot }) {
  switch (spot) {
    case "projects":
      return (
        <div className="grid gap-3">
          <p className="text-white/70">The monitor shows the live fleet map I build at work. Five things I&apos;ve shipped:</p>
          {PROJECTS.map((p) => (
            <div key={p.name} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-[12px] font-semibold text-amber-300">{p.tag}</div>
              <div className="mt-1 text-[16px] font-bold">{p.name}</div>
              <p className="mt-1.5 text-[14px] leading-relaxed text-white/70">{p.body}</p>
            </div>
          ))}
          <Link href="/#projects" className="text-[14px] font-semibold text-amber-300 underline underline-offset-4">Full write-ups on the text site →</Link>
        </div>
      );
    case "about":
      return (
        <div className="grid gap-3 text-[15px] leading-relaxed text-white/80">
          <p className="text-[20px] font-bold text-white">Hi, I&apos;m Shubham.</p>
          <p>I&apos;m a .NET backend developer at Amnex Infotechnologies in Ahmedabad. I build the systems that track about 700 city buses live: GPS ingestion, trip and ETA logic, and the maps a control room watches all day.</p>
          <p>{EXPERIENCE_LABEL} years of experience ({EXPERIENCE_BREAKDOWN}). Open to .NET and full-stack roles, in Ahmedabad or remote.</p>
          <p className="text-white/60">This is my room. Click around: the monitor, the whiteboard, the shelves and my phone each open a part of my work.</p>
        </div>
      );
    case "experience":
      return (
        <div className="grid gap-4">
          <div className="text-[44px] font-extrabold leading-none text-amber-300">{EXPERIENCE_LABEL} yrs</div>
          <div className="text-white/60">{EXPERIENCE_BREAKDOWN}</div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="text-[16px] font-bold">Software Developer · Amnex Infotechnologies</div>
            <div className="text-[13px] text-white/60">Sep 2024 – present · Ahmedabad</div>
            <p className="mt-2 text-[14px] text-white/70">Backend for vehicle tracking, GPS ingestion, panic alerts and passenger systems for city transport authorities.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="text-[16px] font-bold">Intern · Amnex Infotechnologies</div>
            <div className="text-[13px] text-white/60">Feb 2024 – Aug 2024</div>
          </div>
        </div>
      );
    case "education":
      return (
        <div className="grid gap-3">
          {[
            ["B.E., Computer Engineering", "Vishwakarma Government Engineering College, Ahmedabad", "CGPA 8.12 · 2021 – 2024"],
            ["Diploma, Computer Engineering", "Ganpat University, Mehsana", "CGPA 9.48 · 2018 – 2021"],
          ].map(([d, s, m]) => (
            <div key={d} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="text-[16px] font-bold">{d}</div>
              <div className="text-[14px] text-white/70">{s}</div>
              <div className="mt-1 text-[13px] text-amber-300">{m}</div>
            </div>
          ))}
        </div>
      );
    case "stack":
      return (
        <div className="grid gap-4">
          {STACK.map(([cat, items]) => (
            <div key={cat}>
              <div className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-white/50">{cat}</div>
              <div className="flex flex-wrap gap-2">{items.map((i) => <Chip key={i}>{i}</Chip>)}</div>
            </div>
          ))}
        </div>
      );
    case "contact":
      return (
        <div className="grid gap-3">
          {[
            ["Email", "modhshubham3@gmail.com", "mailto:modhshubham3@gmail.com?subject=Regarding%20a%20.NET%20role"],
            ["LinkedIn", "shubham-modh", "https://www.linkedin.com/in/shubham-modh-26a23021b"],
            ["GitHub", "modhshubham3", "https://github.com/modhshubham3"],
            ["Resume", "Download PDF", "/ShubhamModh_Resume.pdf"],
          ].map(([k, v, h]) => (
            <a key={k} href={h} {...(h.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition-colors hover:border-amber-300/60">
              <span><span className="block text-[12px] text-white/50">{k}</span><span className="text-[16px] font-semibold">{v}</span></span>
              <span aria-hidden="true">↗</span>
            </a>
          ))}
        </div>
      );
    case "view":
      return (
        <div className="grid gap-3 text-[15px] leading-relaxed text-white/80">
          <p>The view from my desk: the road below, an open field, and the towers beyond.</p>
          <p className="text-white/60">Drag to look around. Switch between morning, day, sunset and night at the top, and open or close the curtains (or click them, or press C).</p>
        </div>
      );
  }
}

export default function Room() {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<SceneApi | null>(null);
  const markerRefs = useRef<Partial<Record<Spot, HTMLButtonElement | null>>>({});
  const [open, setOpen] = useState<Spot | null>(null);
  const [tip, setTip] = useState<{ s: Spot; x: number; y: number } | null>(null);
  const [mood, setMood] = useState<Mood>("day");
  const [curtainsOpen, setCurtainsOpen] = useState(true);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loadPct, setLoadPct] = useState(0);

  useEffect(() => {
    let disposed = false;
    let api: SceneApi | null = null;
    (async () => {
      try {
        const { createScene } = await import("./scene");
        if (disposed || !hostRef.current) return;
        const markers: Partial<Record<Spot, HTMLElement>> = {};
        (Object.keys(markerRefs.current) as Spot[]).forEach((k) => { const m = markerRefs.current[k]; if (m) markers[k] = m; });
        api = createScene(hostRef.current, {
          markers,
          experienceLabel: EXPERIENCE_LABEL,
          place: PLACE,
          onHover: (s, x, y) => setTip(s ? { s, x, y } : null),
          onPick: (s) => { setOpen(s); setTip(null); api?.focus(s); },
          onCurtains: setCurtainsOpen,
          onProgress: (p) => setLoadPct((q) => Math.max(q, p)),
        });
        apiRef.current = api;
        // start in the mood of the hour in Ahmedabad
        const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
        const m: Mood = h >= 19 || h < 6 ? "night" : h >= 17 ? "sunset" : h < 10 ? "morning" : "day";
        api.setMood(m); setMood(m);
        setReady(true);
      } catch {
        setFailed(true);
      }
    })();
    return () => { disposed = true; api?.dispose(); apiRef.current = null; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const openSpot = (s: Spot) => { setOpen(s); apiRef.current?.focus(s); };
  const close = () => { setOpen(null); apiRef.current?.focus(null); };
  const pickMood = (m: Mood) => { setMood(m); apiRef.current?.setMood(m); };

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#0d1117] text-white">
      <div ref={hostRef} className="absolute inset-0" aria-label="3D model of Shubham's room. Drag to look around; the labelled objects open sections." />

      {/* markers over clickable objects */}
      {(Object.keys(LABELS) as Spot[]).map((s) => (
        <button
          key={s}
          ref={(el) => { markerRefs.current[s] = el; }}
          onClick={() => openSpot(s)}
          className="group absolute left-0 top-0 flex items-center gap-2 rounded-full border border-white/20 bg-black/55 py-1 pl-1.5 pr-3 text-[12px] font-semibold opacity-0 backdrop-blur transition-opacity hover:bg-amber-300 hover:text-black focus-visible:outline-2 focus-visible:outline-amber-300"
          style={{ display: open ? "none" : undefined }}
        >
          <span className="relative flex h-3 w-3"><span className="absolute inset-0 animate-ping rounded-full bg-amber-300/70 motion-reduce:animate-none" /><span className="relative h-3 w-3 rounded-full bg-amber-300" /></span>
          {LABELS[s]}
        </button>
      ))}

      {tip && !open && (
        <div className="pointer-events-none fixed z-30 rounded-lg bg-black/80 px-2.5 py-1.5 text-[12px] font-semibold" style={{ left: tip.x + 14, top: tip.y + 14 }}>
          {LABELS[tip.s]} · click to open
        </div>
      )}

      {/* header */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="pointer-events-auto rounded-2xl border border-white/10 bg-black/50 px-4 py-3 backdrop-blur-md max-sm:px-3 max-sm:py-2">
          <div className="text-[17px] font-bold tracking-tight max-sm:text-[15px]">Shubham Modh</div>
          <div className="text-[13px] text-white/70 max-sm:text-[12px]">.NET backend developer · {EXPERIENCE_LABEL} yrs</div>
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-white/10 bg-black/50 p-1 backdrop-blur-md" role="group" aria-label="Time of day">
            {(["morning", "day", "sunset", "night"] as Mood[]).map((m) => (
              <button key={m} onClick={() => pickMood(m)} aria-pressed={mood === m} className={`rounded-full px-3 py-1.5 text-[12px] font-semibold capitalize transition-colors max-sm:px-2.5 max-sm:text-[11px] ${mood === m ? "bg-amber-300 text-black" : "text-white/75 hover:text-white"}`}>{m}</button>
            ))}
          </div>
          <button onClick={() => apiRef.current?.setCurtains(!curtainsOpen)} aria-pressed={!curtainsOpen} title="Open or close the curtains (C)" className="rounded-full border border-white/10 bg-black/50 px-3 py-2 text-[12px] font-semibold text-white/85 backdrop-blur-md hover:text-white">
            {curtainsOpen ? "Close curtains" : "Open curtains"}
          </button>
          <button onClick={close} title="Back to the starting view" className="rounded-full border border-white/10 bg-black/50 px-3 py-2 text-[12px] font-semibold text-white/85 backdrop-blur-md hover:text-white">⟲ Reset view</button>
          <Link href="/" className="rounded-full border border-amber-300/70 bg-amber-300 px-3.5 py-2 text-[12px] font-bold text-black shadow-[0_0_18px_rgba(252,211,77,.45)] hover:brightness-110">← Classic portfolio</Link>
        </div>
      </header>

      {/* panel */}
      {open && (
        <aside className="absolute bottom-0 right-0 top-auto z-20 max-h-[62vh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d1117]/90 p-6 backdrop-blur-xl md:bottom-4 md:right-4 md:top-24 md:max-h-none md:w-[420px] md:rounded-3xl" aria-label={LABELS[open]}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[22px] font-bold">{LABELS[open]}</h2>
            <button onClick={close} className="rounded-full border border-white/15 px-3 py-1.5 text-[12px] font-semibold hover:bg-white/10" autoFocus>Back to room</button>
          </div>
          <PanelBody spot={open} />
        </aside>
      )}

      {!open && ready && (
        <nav className="absolute inset-x-0 bottom-4 z-20 flex justify-center px-3" aria-label="Sections">
          <div className="flex max-w-full flex-wrap justify-center gap-1.5 rounded-full border border-white/10 bg-black/55 p-1.5 backdrop-blur-md max-sm:gap-1 max-sm:rounded-2xl">
            {(Object.keys(LABELS) as Spot[]).map((s) => (
              <button key={s} onClick={() => openSpot(s)} className="shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold text-white/80 hover:bg-white/10 hover:text-white max-sm:px-2.5 max-sm:text-[11.5px]">{LABELS[s]}</button>
            ))}
          </div>
        </nav>
      )}

      {!failed && <Loader pct={ready ? loadPct : Math.min(loadPct, 8)} />}
      {failed && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-[#0d1117] p-6 text-center">
          <div>
            <p className="text-[16px] font-semibold">This browser can&apos;t show the 3D room.</p>
            <Link href="/" className="mt-3 inline-block text-amber-300 underline">Open the text portfolio →</Link>
          </div>
        </div>
      )}
    </div>
  );
}

/* Loading screen: name in big serif, a live percentage, and what's being loaded, then it fades into the room.
   Holds on for at least ~1.4 s so it never just flashes; gives up waiting after 20 s. */
function Loader({ pct }: { pct: number }) {
  const [shown, setShown] = useState(0);      // the number on screen counts up smoothly to pct
  const [phase, setPhase] = useState<"in" | "out" | "gone">("in");
  const [t0] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      const target = Date.now() - t0 > 20000 ? 100 : pct;
      setShown((v) => (v >= target ? v : Math.min(target, v + Math.max(1, Math.round((target - v) / 6)))));
    }, 40);
    return () => window.clearInterval(id);
  }, [pct, t0]);
  useEffect(() => {
    if (shown < 100 || phase !== "in") return;
    const wait = Math.max(0, 1400 - (Date.now() - t0));
    const a = window.setTimeout(() => setPhase("out"), wait + 250);
    return () => window.clearTimeout(a);
  }, [shown, phase, t0]);
  // after the fade, take it out of the page (its own effect, so the phase change above can't cancel it)
  useEffect(() => {
    if (phase !== "out") return;
    const b = window.setTimeout(() => setPhase("gone"), 900);
    return () => window.clearTimeout(b);
  }, [phase]);
  if (phase === "gone") return null;
  const status = shown < 10 ? "Opening the room…" : shown < 45 ? "Bringing in the desk and the lounge…" : shown < 80 ? "Putting the chai on…" : shown < 100 ? "Switching on the lights…" : "Welcome in.";
  return (
    <div role="status" aria-live="polite" aria-label={`Loading the room, ${shown}%`}
      className={`absolute inset-0 z-50 flex flex-col bg-[#1b1922] text-[#f5ede6] transition-opacity duration-700 ${phase === "out" ? "pointer-events-none opacity-0" : "opacity-100"}`}>
      <div className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col px-6 py-10 sm:px-10">
        <div className="flex justify-between text-[13px] text-white/65">
          <span>Portfolio</span>
          <span>Ahmedabad, India</span>
        </div>
        <div className="mt-auto flex items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="text-[15px] text-white/70">.NET Backend Developer <span className="text-amber-300">+</span> Real-time Systems</p>
            <h1 className="mt-2 font-serif text-[clamp(48px,8.2vw,124px)] font-bold leading-[0.95] tracking-[-0.02em] sm:whitespace-nowrap">
              Shubham Modh<span className="text-amber-300">.</span>
            </h1>
            <p className="mt-5 text-[15px] text-white/70">Systems that stay up.</p>
          </div>
          <div className="shrink-0 pb-1 font-sans text-[clamp(44px,6vw,76px)] font-extralight leading-none text-white/55 tabular-nums">
            {shown}<sup className="ml-0.5 align-top text-[0.45em]">%</sup>
          </div>
        </div>
        <div className="mt-10 h-px w-full bg-white/12">
          <div className="h-px bg-amber-300/80 transition-[width] duration-200" style={{ width: `${shown}%` }} />
        </div>
        <div className="mt-4 flex items-center justify-between gap-4 text-[13px] text-white/65">
          <span>{status}</span>
          <span className="max-sm:hidden"><kbd className="mr-1.5 rounded border border-white/25 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-white">Drag</kbd>to look around the room</span>
          <span className="sm:hidden"><kbd className="mr-1.5 rounded border border-white/25 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-white">Swipe</kbd>to look around</span>
        </div>
      </div>
    </div>
  );
}

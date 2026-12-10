import { EXPERIENCE_LABEL } from "../lib/experience";
import { HangingIdCard } from "../ls/HangingIdCard";
import LiveMap from "../LiveMap";
import TrackedLink from "../TrackedLink";

const ACCENT = "#6d3bf5";

const idFacts = [
  { k: "Specialty", v: "Real-Time .NET" },
  { k: "Location", v: "Ahmedabad" },
  { k: "Experience", v: `${EXPERIENCE_LABEL} Years` },
  { k: "Status", v: "Active", ok: true },
];

const socials = [
  {
    label: "GitHub",
    href: "https://github.com/modhshubham3",
    path: "M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03a9.5 9.5 0 0 1 5 0c1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.86v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z",
  },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/shubham-modh-26a23021b",
    path: "M6.94 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM3.2 8.98h3.5V21H3.2V8.98Zm5.7 0h3.35v1.64h.05c.47-.84 1.6-1.72 3.3-1.72 3.53 0 4.18 2.18 4.18 5.02V21h-3.5v-5.37c0-1.28-.02-2.93-1.9-2.93-1.9 0-2.2 1.4-2.2 2.84V21H8.9V8.98Z",
  },
  {
    label: "Email",
    href: "mailto:modhshubham3@gmail.com",
    path: "M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6Zm2.4.6L12 12.2l7.6-5.6H4.4Z",
  },
];

export default function HeroTemplate() {
  return (
    <section id="home" className="px-6 pt-[120px] max-[900px]:pt-[104px]">
      <div className="mx-auto grid max-w-[1340px] grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] items-center gap-12 max-[900px]:grid-cols-1 max-[900px]:gap-4">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3.5 py-1.5 text-[13px] font-medium text-muted shadow-card">
            <span className="h-2 w-2 rounded-full bg-ok motion-safe:animate-pulse-dot" />
            Available for work
          </span>

          <h1 className="mt-6 text-[clamp(40px,6.4vw,72px)] font-extrabold leading-[1.05] tracking-[-0.03em]">
            Hi, I&rsquo;m
            <br />
            <span className="bg-gradient-to-r from-[#7c3aed] via-[#5b6cf9] to-[#2f9bf5] bg-clip-text text-transparent">
              Shubham Modh
            </span>
          </h1>

          <p className="mt-6 max-w-[52ch] text-[18px] leading-[1.65] text-muted">
            I build real-time systems that stay up. Full-stack .NET developer
            keeping ~700 public buses on the map, at roughly six million GPS
            packets a day.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <a href="#projects" className="btn-hero btn-hero-solid">
              View Work
              <span className="btn-arrow" aria-hidden="true">
                →
              </span>
            </a>
            <TrackedLink
              event="resume_open"
              where="hero"
              href="/ShubhamModh_Resume.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-hero btn-hero-ghost"
            >
              Resume
              <span className="btn-down" aria-hidden="true">
                ↓
              </span>
            </TrackedLink>
          </div>

          <TrackedLink
            event="room_open"
            where="hero"
            href="/room/"
            className="room-cta group mt-6 inline-flex max-w-full items-center gap-3.5 rounded-2xl px-5 py-3.5 text-ink no-underline transition-transform duration-200 hover:-translate-y-0.5"
          >
            <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#7c3aed] to-[#2f9bf5] text-[22px]">
              🧑‍💻
            </span>
            <span className="flex min-w-0 flex-col text-left">
              <span className="flex flex-wrap items-center justify-start gap-2 text-left text-[16.5px] font-bold">
                Step into my 3D room
                <span className="rounded-full bg-gradient-to-r from-[#7c3aed] to-[#2f9bf5] px-2 py-[1px] font-mono text-[10.5px] font-bold uppercase tracking-wider text-white">
                  New
                </span>
              </span>
              <span className="text-[13.5px] text-muted">
                My desk on the 7th floor in Ahmedabad. Walk around, zoom in, click to explore.
              </span>
            </span>
            <span aria-hidden="true" className="ml-1 text-[20px] text-[#6d3bf5] transition-transform duration-200 group-hover:translate-x-1">
              →
            </span>
          </TrackedLink>

          <ul className="mt-8 flex flex-wrap gap-x-7 gap-y-2 text-[14px] text-muted">
            <li>
              <strong className="text-ink">~700</strong> buses live-tracked
            </li>
            <li>
              <strong className="text-ink">~6M</strong> GPS packets a day
            </li>
            <li>
              <strong className="text-ink">3</strong> transport authorities
            </li>
          </ul>

          <p className="mt-5 text-[15px] text-muted">
            Open to .NET and full-stack roles, Ahmedabad or remote.{" "}
            <a
              href="mailto:modhshubham3@gmail.com?subject=Opportunity"
              className="font-semibold text-ink underline underline-offset-4"
            >
              modhshubham3@gmail.com
            </a>
          </p>

          <div className="mt-6 flex items-center gap-5">
            {socials.map((s) => (
              <a
                key={s.label}
                href={s.href}
                target={s.href.startsWith("http") ? "_blank" : undefined}
                rel={s.href.startsWith("http") ? "noopener noreferrer" : undefined}
                aria-label={s.label}
                className="social-ico text-muted"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" className="h-[21px] w-[21px]">
                  <path d={s.path} />
                </svg>
              </a>
            ))}
          </div>
        </div>

        <div className="relative flex flex-col items-center max-[900px]:mt-2">
          {/* the city he keeps on the map, faint, behind the ID card */}
          <div
            className="pointer-events-none absolute inset-x-0 overflow-hidden min-[901px]:inset-x-[-8%] top-[8%] bottom-[2%] opacity-60 [mask-image:radial-gradient(ellipse_at_center,#000_35%,transparent_75%)]"
            aria-hidden="true"
          >
            <LiveMap className="h-full w-full" />
          </div>
          <HangingIdCard
            className="relative z-10"
            ropeLength={120}
            ropeColor="#1f2430"
            accentColor={ACCENT}
            name="Shubham Modh"
            role="Full-Stack .NET Developer"
          >
            <div className="flex h-full w-full flex-col overflow-hidden">
              {/* lanyard clamp */}
              <div className="flex justify-center bg-panel pb-1 pt-2">
                <span className="h-[8px] w-[62px] rounded-full bg-[#1f2430]" />
              </div>

              {/* photo panel — purple fading to white, with a diagonal shine */}
              <div
                className="relative flex justify-center px-4 pb-6 pt-5"
                style={{
                  background:
                    "linear-gradient(135deg, #7c3aed 0%, #9a6bf7 34%, #d9ccff 72%, #ffffff 100%)",
                }}
              >
                <span
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(118deg, transparent 38%, rgba(255,255,255,0.72) 50%, transparent 62%)",
                  }}
                  aria-hidden="true"
                />
                <span className="relative block h-[118px] w-[118px] shrink-0 rounded-full bg-gradient-to-br from-[#fca5a5] via-[#f0abfc] to-[#67e8f9] p-[3px] shadow-lg">
                  <img
                    src="/shubham.jpg"
                    alt="Shubham Modh"
                    width={118}
                    height={118}
                    className="block h-[112px] w-[112px] rounded-full object-cover"
                    style={{ objectPosition: "60% 20%" }}
                  />
                </span>
              </div>

              <div className="flex flex-1 flex-col bg-panel px-4 pb-4 pt-3">
                <p className="text-center text-[18px] font-bold leading-tight text-ink">
                  Shubham Modh
                </p>
                <p className="mt-2 self-center rounded-full border border-line px-3.5 py-1 text-[11.5px] font-semibold text-ink">
                  Full-Stack .NET Developer
                </p>

                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-lg border border-line p-2.5">
                  {idFacts.map((f) => (
                    <div key={f.k}>
                      <p className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-muted">
                        {f.k}
                      </p>
                      <p
                        className={`mt-0.5 text-[12px] font-bold leading-tight ${f.ok ? "text-ok" : "text-ink"}`}
                      >
                        {f.ok ? "● " : ""}
                        {f.v}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="mt-auto flex items-end gap-[2px] px-1 pt-3" aria-hidden="true">
                  {Array.from({ length: 30 }).map((_, i) => (
                    <div
                      key={i}
                      className="rounded-[1px] bg-ink"
                      style={{
                        width: i % 3 === 0 ? "3px" : "1.5px",
                        height: `${8 + Math.abs(Math.sin(i * 1.3)) * 14}px`,
                      }}
                    />
                  ))}
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="font-mono text-[9px] font-bold tracking-widest text-muted">
                    SM-2024-NET
                  </span>
                  <span className="font-mono text-[9px] tracking-widest text-muted">
                    AMNEX
                  </span>
                </div>
              </div>
            </div>
          </HangingIdCard>
        </div>
      </div>
    </section>
  );
}

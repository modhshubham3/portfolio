/**
 * A small, stylised city map with buses moving along their routes, pure SVG + CSS.
 * No library and no JavaScript: each bus follows its route with CSS offset-path,
 * and everything stands still when the visitor prefers reduced motion (see globals.css).
 */
/* One bus per route, each driving to the end of its route and back. All routes share one 18 s
   leg, and the start offsets were picked by a simulation so no two buses ever overlap
   (closest approach about 78 px in this 500 x 320 map). */
const LEG = 18;
const routes = [
  { id: "a", d: "M20 240 C 90 200, 130 230, 190 180 S 300 110, 360 130 S 450 90, 470 60", offset: 19.04 },
  { id: "b", d: "M30 70 C 110 90, 150 60, 220 110 S 330 230, 400 210 S 460 250, 480 270", offset: 23.44 },
  { id: "c", d: "M240 20 C 230 80, 270 120, 250 170 S 210 260, 260 310", offset: 29.45 },
];

const stops = [
  [190, 180],
  [360, 130],
  [220, 110],
  [400, 210],
  [250, 170],
];

export default function LiveMap({ className = "", dense = false }: { className?: string; dense?: boolean }) {
  return (
    <svg
      viewBox="0 0 500 320"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className={`live-map ${className}`}
    >
      {/* street grid */}
      <g stroke="var(--line)" strokeWidth="1">
        {Array.from({ length: dense ? 12 : 8 }, (_, i) => (
          <line key={`v${i}`} x1={(i + 1) * (500 / (dense ? 13 : 9))} y1="0" x2={(i + 1) * (500 / (dense ? 13 : 9))} y2="320" />
        ))}
        {Array.from({ length: dense ? 8 : 5 }, (_, i) => (
          <line key={`h${i}`} x1="0" y1={(i + 1) * (320 / (dense ? 9 : 6))} x2="500" y2={(i + 1) * (320 / (dense ? 9 : 6))} />
        ))}
      </g>

      {/* routes */}
      {routes.map((r) => (
        <path key={r.id} d={r.d} fill="none" stroke="var(--accent)" strokeOpacity="0.35" strokeWidth="3" strokeLinecap="round" />
      ))}

      {/* stops, with a geofence ring on one of them */}
      {stops.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="4" fill="var(--panel)" stroke="var(--muted)" strokeWidth="1.5" />
      ))}
      <circle cx="360" cy="130" r="18" fill="var(--accent-dim)" stroke="var(--accent)" strokeOpacity="0.5" className="live-map-fence" />

      {/* buses: a small top-down bus that turns with the road */}
      {routes.map((r) => (
        <g
          key={r.id}
          className="live-map-bus"
          style={{
            offsetPath: `path("${r.d}")`,
            animationDuration: `${LEG}s`,
            animationDelay: `-${r.offset}s`,
          }}
        >
          <ellipse rx="17" ry="11" fill="var(--accent)" opacity="0.16" />
          <rect x="-12" y="-6" width="24" height="12" rx="3.5" fill="var(--accent)" stroke="var(--panel)" strokeWidth="1.5" />
          <rect x="-9.5" y="-3.6" width="3.2" height="7.2" rx="1" fill="var(--panel)" opacity="0.9" />
          <rect x="6.3" y="-3.6" width="3.2" height="7.2" rx="1" fill="var(--panel)" opacity="0.9" />
          <rect x="-4.5" y="-3.6" width="9" height="2.2" rx="0.8" fill="var(--panel)" opacity="0.55" />
          <rect x="-4.5" y="1.4" width="9" height="2.2" rx="0.8" fill="var(--panel)" opacity="0.55" />
        </g>
      ))}
    </svg>
  );
}

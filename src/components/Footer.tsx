export default function Footer() {
  return (
    <footer className="mt-[100px] border-t border-line pb-11 pt-[34px]">
      <div className="mx-auto flex max-w-[1340px] flex-wrap justify-between gap-x-[30px] gap-y-3 px-7 font-mono text-[12.5px] text-muted">
        <span>© 2026 SHUBHAM MODH · ALL RIGHTS RESERVED</span>
        <span>BUILT WITH NEXT.JS &amp; TAILWIND CSS · <a href="/room/" className="text-accent no-underline hover:underline">3D ROOM</a> WITH THREE.JS (DESK PROPS COURTESY OF VARUN GODHAM)</span>
      </div>
    </footer>
  );
}

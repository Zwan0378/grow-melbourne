export function Footer() {
  return (
    <footer className="border-t border-[var(--line)] px-5 py-14 text-center md:px-14">
      <a href="#/" className="font-display text-[20px] text-[var(--ink)]">
        Grow Melbourne
      </a>
      <p className="mx-auto mt-3 max-w-[56ch] text-[12.5px] leading-relaxed text-[var(--ink-3)]">
        Built on published Victorian Government and City of Melbourne open data, reused under CC BY
        4.0. Suburb, event and request figures shown here are sample values for iteration 1.
      </p>
      <nav className="mt-6 flex flex-wrap justify-center gap-7 text-[14px] text-[var(--ink-2)]">
        <a href="#/" className="transition-colors hover:text-[var(--leaf)]">
          Home
        </a>
        <a href="#/explore" className="transition-colors hover:text-[var(--leaf)]">
          Explore
        </a>
        <a href="#/report" className="transition-colors hover:text-[var(--leaf)]">
          Report
        </a>
      </nav>
    </footer>
  )
}

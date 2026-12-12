function PlaneIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
    </svg>
  );
}

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-8">
        {/* Brand */}
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-sky-700 text-white shadow-sm shadow-sky-600/30">
          <PlaneIcon className="h-5 w-5 rotate-45" />
        </span>
        <div>
          <p className="text-base font-extrabold leading-tight tracking-tight text-slate-900">
            Sky<span className="text-sky-600">Book</span>
          </p>
          <p className="text-xs text-slate-500">Book flights fast. Get your PNR instantly.</p>
        </div>
      </div>

      <div className="border-t border-slate-100">
        <p className="mx-auto max-w-6xl px-4 py-4 text-center text-xs text-slate-400 md:text-left">
          © {new Date().getFullYear()} SkyBook. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
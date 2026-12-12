import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../componets/Authprovider";

function PlaneIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
    </svg>
  );
}

const userLinks = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/flights", label: "Flights" },
  { to: "/bookings", label: "Bookings" },
];
const adminLinks = [{ to: "/admin/dashboard", label: "Admin Dashboard" }];

const pill = ({ isActive }) =>
  `rounded-full border px-5 py-2 text-[15px] font-medium transition ${
    isActive
      ? "border-amber-300 bg-amber-100 text-amber-800 shadow-sm"
      : "border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900"
  }`;

export default function Header() {
  const { user, isAuthenticated, isStaff, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef(null);

  const links = isStaff ? adminLinks : userLinks;
  const initial = (user?.username || "U").charAt(0).toUpperCase();

  useEffect(() => {
    setMenuOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto grid h-[72px] max-w-7xl grid-cols-[auto_1fr_auto] items-center gap-6 px-4">
        {/* Logo */}
        <Link
          to={isAuthenticated ? (isStaff ? "/admin/dashboard" : "/dashboard") : "/"}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-red-500 to-red-700 text-white shadow-sm shadow-red-600/30">
            <PlaneIcon className="h-5 w-5 rotate-45" />
          </span>
          <span className="leading-tight">
            <span className="block text-xl font-extrabold tracking-tight text-slate-900">
              Sky<span className="text-red-600">Book</span>
            </span>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Lowest fares. Instant PNR.
            </span>
          </span>
        </Link>

        {/* Centre pill nav */}
        <nav className="hidden items-center justify-center gap-1 md:flex" aria-label="Main">
          {isAuthenticated &&
            links.map((l) => (
              <NavLink key={l.to} to={l.to} className={pill}>
                {l.label}
              </NavLink>
            ))}
        </nav>

        {/* Right */}
        <div className="flex items-center justify-end gap-2">
          {!isAuthenticated ? (
            <>
              <Link
                to="/register"
                className="hidden rounded-full px-5 py-2 text-[15px] font-medium text-slate-700 transition hover:bg-slate-100 sm:block"
              >
                Register
              </Link>
              <Link
                to="/login"
                className="rounded-full border border-slate-300 bg-white px-6 py-2 text-[15px] font-semibold text-slate-800 shadow-sm transition hover:border-slate-400 hover:bg-slate-50"
              >
                Login
              </Link>
            </>
          ) : (
            <>
              <div className="relative hidden md:block" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="flex items-center gap-2 rounded-full border border-slate-300 bg-white py-1.5 pl-1.5 pr-4 text-[15px] font-medium text-slate-800 shadow-sm transition hover:border-slate-400"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-800">
                    {initial}
                  </span>
                  <span className="max-w-[8rem] truncate">{user?.username}</span>
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10"
                  >
                    <div className="border-b border-slate-100 px-4 py-3">
                      <p className="truncate text-sm font-semibold text-slate-900">{user?.username}</p>
                      <p className="text-xs text-slate-500">{isStaff ? "Administrator" : "Traveller"}</p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="block w-full px-4 py-2.5 text-left text-sm font-medium text-red-600 hover:bg-red-50"
                    >
                      Logout
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setMobileOpen((o) => !o)}
                aria-label="Toggle menu"
                aria-expanded={mobileOpen}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 text-slate-700 md:hidden"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
                  {mobileOpen ? (
                    <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                  ) : (
                    <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
                  )}
                </svg>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Mobile panel */}
      {isAuthenticated && mobileOpen && (
        <div className="border-t border-slate-200 bg-white md:hidden">
          <div className="mx-auto max-w-7xl space-y-1 px-4 py-3">
            <p className="px-3 pb-1 text-xs text-slate-500">Signed in as {user?.username}</p>
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `block rounded-xl px-4 py-2.5 text-sm font-medium ${
                    isActive ? "bg-amber-100 text-amber-800" : "text-slate-700 hover:bg-slate-50"
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={handleLogout}
              className="block w-full rounded-xl px-4 py-2.5 text-left text-sm font-medium text-red-600 hover:bg-red-50"
            >
              Logout
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
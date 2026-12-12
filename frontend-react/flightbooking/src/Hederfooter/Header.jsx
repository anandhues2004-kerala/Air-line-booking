import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../componets/Authprovider";

export default function Header() {
  const { user, isAuthenticated, isStaff, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
        <Link
          to={isAuthenticated ? (isStaff ? "/admin/dashboard" : "/dashboard") : "/"}
          className="text-lg font-bold tracking-tight text-sky-900"
        >
          SkyBook
        </Link>

        <nav className="flex items-center gap-4 sm:gap-6 text-sm font-medium text-slate-600">
          {!isAuthenticated ? (
            <>
              <Link to="/login" className="hover:text-sky-700 transition">
                Login
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-sky-600 px-3.5 py-2 text-white hover:bg-sky-700 transition"
              >
                Register
              </Link>
            </>
          ) : isStaff ? (
            <>
              <Link
                to="/admin/dashboard"
                className="hover:text-sky-700 transition"
              >
                Admin Dashboard
              </Link>
              <span className="hidden sm:inline text-xs text-slate-400">
                {user?.username} (Admin)
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/dashboard" className="hover:text-sky-700 transition">
                Dashboard
              </Link>
              <Link to="/flights" className="hover:text-sky-700 transition">
                Flights
              </Link>
              <Link to="/bookings" className="hover:text-sky-700 transition">
                Bookings
              </Link>
              <span className="hidden md:inline text-xs text-slate-400">
                {user?.username}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                Logout
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "./Authprovider";

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [form, setForm] = useState({
    username: "",
    password: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const data = await login(form);
      const isAdmin = Boolean(data.is_staff || data.is_superuser);

      navigate(isAdmin ? "/admin/dashboard" : "/dashboard", { replace: true });
    } catch (err) {
      const data = err.response?.data;
      setError(
        typeof data === "string"
          ? data
          : data?.error ||
              data?.detail ||
              "Login failed. Please check your credentials or admin approval status."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center bg-gradient-to-b from-sky-50/70 via-slate-50 to-slate-100 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-7 shadow-md">
        <div className="inline-flex items-center gap-2 rounded-full bg-sky-50 border border-sky-200/80 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sky-700">
          <span>Passenger Portal</span>
        </div>

        <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
          Welcome Back
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Sign in to manage itineraries, view e-tickets, and track flight status.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Username
            </label>
            <input
              name="username"
              type="text"
              placeholder="Enter your username"
              autoComplete="username"
              value={form.username}
              onChange={handleChange}
              required
              className="w-full rounded-lg border border-slate-300 bg-slate-50/40 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-slate-700">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-sky-600 hover:text-sky-700 hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <input
              name="password"
              type="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              value={form.password}
              onChange={handleChange}
              required
              className="w-full rounded-lg border border-slate-300 bg-slate-50/40 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-50 transition"
          >
            {loading ? "Signing in to portal..." : "Sign In"}
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="mt-6 border-t border-slate-100 pt-4 text-center text-sm text-slate-600">
          New passenger?{" "}
          <Link to="/register" className="font-semibold text-sky-600 hover:underline">
            Create an account
          </Link>
        </div>
      </div>
    </div>
  );
}

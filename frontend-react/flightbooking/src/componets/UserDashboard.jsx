import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axiosInstance from "../axiosinstance";
import { useAuth } from "./Authprovider";

function PlaneIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
    </svg>
  );
}

function StatCard({ label, value, loading, accent }) {
  return (
    <div className={`rounded-2xl border border-slate-200 border-l-4 bg-white px-4 py-3 shadow-sm ${accent.bar}`}>
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-extrabold ${accent.text}`}>{loading ? "—" : value}</p>
    </div>
  );
}

function statusBadge(status) {
  const s = String(status || "").toUpperCase();
  if (s === "CONFIRMED") return "bg-emerald-100 text-emerald-700";
  if (s === "CANCELLED" || s === "CANCELLED_BY_AIRLINE") return "bg-red-100 text-red-700";
  return "bg-slate-100 text-slate-700";
}

export default function UserDashboard() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [filter, setFilter] = useState("ALL"); // ALL | CONFIRMED | UNPAID
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadBookings() {
      setLoading(true);
      setError("");
      try {
        const res = await axiosInstance.get("/bookings/");
        if (active) {
          setBookings(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.detail || "Unable to load your bookings."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadBookings();
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const confirmed = bookings.filter(
      (b) => b.booking_status === "CONFIRMED"
    ).length;
    const unpaid = bookings.filter(
      (b) => b.payment_status !== "PAID" && b.booking_status !== "CANCELLED"
    ).length;
    const upcoming = bookings.filter((b) => {
      const dateStr = b.flight?.travel_date || b.travel_date || "";
      return dateStr >= today && b.booking_status !== "CANCELLED";
    }).length;

    return {
      total: bookings.length,
      confirmed,
      unpaid,
      upcoming,
    };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    if (filter === "CONFIRMED") {
      return bookings.filter((b) => b.booking_status === "CONFIRMED");
    }
    if (filter === "UNPAID") {
      return bookings.filter(
        (b) => b.payment_status !== "PAID" && b.booking_status !== "CANCELLED"
      );
    }
    return bookings;
  }, [bookings, filter]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      {/* Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-slate-950 via-[#0b1740] to-[#12204f] px-6 py-6 text-white shadow-lg shadow-slate-900/10 sm:px-8">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Hello, {user?.username || "Traveler"}
            </h1>
            <p className="mt-1.5 max-w-xl text-sm text-slate-300">
              See your upcoming trips, check your PNRs and finish pending payments.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Link
              to="/flights"
              className="rounded-full bg-gradient-to-r from-red-600 to-red-700 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-black/30 transition hover:from-red-700 hover:to-red-800"
            >
              Book a flight
            </Link>
            <Link
              to="/bookings"
              className="rounded-full border border-white/30 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20"
            >
              Manage bookings
            </Link>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Stats */}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total bookings" value={stats.total} loading={loading} accent={{ bar: "border-l-slate-400", text: "text-slate-900" }} />
        <StatCard label="Upcoming trips" value={stats.upcoming} loading={loading} accent={{ bar: "border-l-sky-500", text: "text-sky-700" }} />
        <StatCard label="Confirmed" value={stats.confirmed} loading={loading} accent={{ bar: "border-l-emerald-500", text: "text-emerald-600" }} />
        <StatCard label="Needs payment" value={stats.unpaid} loading={loading} accent={{ bar: "border-l-amber-500", text: "text-amber-600" }} />
      </div>

      {/* Reservations */}
      <div className="mt-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-bold text-slate-900">Your reservations</h2>

          <div className="inline-flex self-start rounded-full border border-slate-200 bg-slate-50 p-1">
            {[
              { id: "ALL", label: "All" },
              { id: "CONFIRMED", label: "Confirmed" },
              { id: "UNPAID", label: "Unpaid" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`cursor-pointer rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                  filter === tab.id
                    ? "bg-amber-500 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <PlaneIcon className="h-5 w-5 rotate-45" />
            </span>
            <p className="mt-3 text-sm text-slate-500">No bookings match this filter.</p>
            <Link
              to="/flights"
              className="mt-3 inline-flex rounded-full bg-gradient-to-r from-red-600 to-red-700 px-5 py-2 text-xs font-semibold text-white shadow-md shadow-red-700/25 transition hover:from-red-700 hover:to-red-800"
            >
              Search flights
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredBookings.slice(0, 6).map((b) => {
              const needsPayment =
                b.payment_status !== "PAID" && b.booking_status !== "CANCELLED";

              return (
                <div
                  key={b.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 sm:flex">
                      <PlaneIcon className="h-4 w-4 rotate-45" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {b.flight?.flight_name || "Flight"} · {b.origin} → {b.destination}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-800">
                          {b.pnr}
                        </span>{" "}
                        · {b.flight?.travel_date || b.travel_date || "—"} · Seat{" "}
                        <span className="font-medium text-slate-700">
                          {b.seat?.seat_number || "—"}
                        </span>{" "}
                        · ₹{b.price}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusBadge(b.booking_status)}`}>
                      {b.booking_status}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        b.payment_status === "PAID"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {b.payment_status}
                    </span>
                    {needsPayment && (
                      <Link
                        to="/bookings"
                        className="rounded-full bg-gradient-to-r from-red-600 to-red-700 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:from-red-700 hover:to-red-800"
                      >
                        Pay now
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
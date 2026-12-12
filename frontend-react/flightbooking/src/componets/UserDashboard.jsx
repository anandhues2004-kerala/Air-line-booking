import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axiosInstance from "../axiosinstance";
import { useAuth } from "./Authprovider";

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
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-sky-900 via-sky-800 to-indigo-900 p-6 sm:p-8 text-white shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-200">
              Passenger Portal
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold">
              Hello, {user?.username || "Traveler"}
            </h1>
            <p className="mt-2 text-sm text-sky-100 max-w-xl">
              Track your upcoming departures, check generated PNRs, and finish
              pending payments in one place.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/flights"
              className="rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-sky-950 hover:bg-sky-50 transition"
            >
              + Book a Flight
            </Link>
            <Link
              to="/bookings"
              className="rounded-lg border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20 transition"
            >
              Manage Bookings
            </Link>
          </div>
        </div>
      </div>

      {error && (
        <div className="mt-6 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Total Bookings
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {loading ? "—" : stats.total}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Upcoming Trips
          </p>
          <p className="mt-2 text-3xl font-bold text-sky-600">
            {loading ? "—" : stats.upcoming}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Confirmed
          </p>
          <p className="mt-2 text-3xl font-bold text-emerald-600">
            {loading ? "—" : stats.confirmed}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Action Needed
          </p>
          <p className="mt-2 text-3xl font-bold text-amber-600">
            {loading ? "—" : stats.unpaid}
          </p>
        </div>
      </div>

      {/* Filter Tabs & Booking List */}
      <div className="mt-8 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-900">
            Your Reservations
          </h2>

          <div className="inline-flex rounded-lg bg-slate-100 p-1 self-start">
            {[
              { id: "ALL", label: "All" },
              { id: "CONFIRMED", label: "Confirmed" },
              { id: "UNPAID", label: "Unpaid" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  filter === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Loading your reservations...
          </p>
        ) : filteredBookings.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            No bookings match this filter.{" "}
            <Link
              to="/flights"
              className="font-semibold text-sky-600 hover:underline"
            >
              Search flights
            </Link>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {filteredBookings.slice(0, 6).map((b) => {
              const needsPayment =
                b.payment_status !== "PAID" && b.booking_status !== "CANCELLED";

              return (
                <div
                  key={b.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                        {b.pnr}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {b.flight?.flight_name || "Flight"} • {b.origin} →{" "}
                        {b.destination}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Travel Date:{" "}
                      <span className="font-medium text-slate-700">
                        {b.flight?.travel_date || b.travel_date || "—"}
                      </span>{" "}
                      | Seat:{" "}
                      <span className="font-medium text-slate-700">
                        {b.seat?.seat_number || "—"}
                      </span>{" "}
                      | Total:{" "}
                      <span className="font-medium text-slate-700">
                        ₹{b.price}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      {b.booking_status}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        b.payment_status === "PAID"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {b.payment_status}
                    </span>
                    {needsPayment && (
                      <Link
                        to="/bookings"
                        className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 transition"
                      >
                        Pay Now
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

import { useEffect, useMemo, useState } from "react";
import axiosInstance from "../axiosinstance";

function extractList(data, keys = []) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    for (const key of ["results", ...keys]) {
      if (Array.isArray(data[key])) return data[key];
    }
  }
  return [];
}

function formatApiError(err, fallback) {
  const status = err.response?.status;
  const data = err.response?.data;
  let detail = "";

  if (typeof data === "string") {
    const isHtml = /<!doctype html|<html/i.test(data);
    detail = isHtml ? "" : data.trim();
  } else {
    detail = data?.detail || data?.error || err.message || "";
  }

  return status ? `[${status}] ${detail || fallback}` : detail || fallback;
}

function isPaymentPaid(item) {
  if (typeof item?.is_paid === "boolean") return item.is_paid;
  const s = String(item?.status || item?.payment_status || "").trim().toUpperCase();
  return ["PAID", "CAPTURED", "SUCCESS", "SUCCESSFUL", "COMPLETED", "VERIFIED"].includes(s);
}

function parseDateSafe(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateTime(value) {
  const d = parseDateSafe(value);
  if (!d) return value || "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatINR(num) {
  return `₹${Number(num || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState("USERS"); // USERS | FLIGHTS | BOOKINGS | PAYMENTS
  const [search, setSearch] = useState("");
  const [pendingUsers, setPendingUsers] = useState([]);
  const [flights, setFlights] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [payments, setPayments] = useState([]);
  const [flightForm, setFlightForm] = useState({
    flight_name: "",
    origin: "",
    destination: "",
    travel_date: "",
    price: "",
  });
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submittingFlight, setSubmittingFlight] = useState(false);
  const [deletingFlightId, setDeletingFlightId] = useState(null);

  const loadAdminData = async () => {
    setLoading(true);
    setError("");
    try {
      const [usersRes, flightsRes, bookingsRes, paymentsRes] = await Promise.all([
        axiosInstance.get("/admin/users/pending/"),
        axiosInstance.get("/admin/flights/"),
        axiosInstance.get("/admin/bookings/"),
        axiosInstance.get("/admin/payments/"),
      ]);
      setPendingUsers(extractList(usersRes.data, ["pending_users", "users"]));
      setFlights(extractList(flightsRes.data, ["flights"]));
      setBookings(extractList(bookingsRes.data, ["bookings"]));
      setPayments(extractList(paymentsRes.data, ["payments"]));
    } catch (err) {
      setError(
        formatApiError(
          err,
          "Could not load admin dashboard data. Check your /admin/ routes and staff permissions."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdminData();
  }, []);

  const handleUserDecision = async (userId, action) => {
    setError("");
    setStatusMsg("");
    try {
      await axiosInstance.post(`/admin/users/${userId}/approve/`, { action });
      setPendingUsers((prev) => prev.filter((u) => u.user_id !== userId));
      setStatusMsg(
        `User #${userId} ${action === "REJECT" ? "rejected" : "approved"}.`
      );
    } catch (err) {
      setError(formatApiError(err, "Failed to update user status."));
    }
  };

  const handleCreateFlight = async (e) => {
    e.preventDefault();
    setError("");
    setStatusMsg("");
    setSubmittingFlight(true);
    try {
      const res = await axiosInstance.post("/admin/flights/", {
        ...flightForm,
        origin: flightForm.origin.trim().toUpperCase(),
        destination: flightForm.destination.trim().toUpperCase(),
      });
      setFlights((prev) => [res.data, ...prev]);
      setFlightForm({
        flight_name: "",
        origin: "",
        destination: "",
        travel_date: "",
        price: "",
      });
      setStatusMsg("New flight added successfully.");
    } catch (err) {
      setError(formatApiError(err, "Could not create flight."));
    } finally {
      setSubmittingFlight(false);
    }
  };

  const handleDeleteFlight = async (flightId) => {
    setError("");
    setStatusMsg("");
    setDeletingFlightId(flightId);
    try {
      await axiosInstance.delete(`/admin/flights/${flightId}/`);
      setFlights((prev) => prev.filter((f) => f.id !== flightId));
      setStatusMsg(`Flight #${flightId} deleted.`);
    } catch (err) {
      setError(formatApiError(err, "Could not delete flight."));
    } finally {
      setDeletingFlightId(null);
    }
  };

  const periodStats = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const curDay = now.getDate();

    const sameDay = (d) =>
      d &&
      d.getFullYear() === curYear &&
      d.getMonth() === curMonth &&
      d.getDate() === curDay;

    const sameMonth = (d) =>
      d && d.getFullYear() === curYear && d.getMonth() === curMonth;

    const sameYear = (d) => d && d.getFullYear() === curYear;

    const activeBookings = bookings.filter(
      (b) => String(b.booking_status || "").toUpperCase() !== "CANCELLED"
    );

    const countBookings = (predicate) =>
      activeBookings.filter((b) => predicate(parseDateSafe(b.created_at))).length;

    const paidPayments = payments.filter((p) => isPaymentPaid(p));
    const sumPaid = (predicate) =>
      paidPayments
        .filter((p) => predicate(parseDateSafe(p.created_at)))
        .reduce((acc, p) => acc + Number(p.amount || 0), 0);

    return {
      dailyBookings: countBookings(sameDay),
      monthlyBookings: countBookings(sameMonth),
      yearlyBookings: countBookings(sameYear),
      dailyAmount: sumPaid(sameDay),
      monthlyAmount: sumPaid(sameMonth),
      yearlyAmount: sumPaid(sameYear),
      totalCollected: paidPayments.reduce(
        (acc, p) => acc + Number(p.amount || 0),
        0
      ),
    };
  }, [bookings, payments]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pendingUsers;
    return pendingUsers.filter(
      (u) =>
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        String(u.phone || "").toLowerCase().includes(q)
    );
  }, [pendingUsers, search]);

  const filteredFlights = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return flights;
    return flights.filter(
      (f) =>
        f.flight_name?.toLowerCase().includes(q) ||
        f.origin?.toLowerCase().includes(q) ||
        f.destination?.toLowerCase().includes(q)
    );
  }, [flights, search]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bookings;
    return bookings.filter(
      (b) =>
        String(b.pnr || "").toLowerCase().includes(q) ||
        String(b.username || "").toLowerCase().includes(q) ||
        String(b.flight_name || "").toLowerCase().includes(q) ||
        String(b.seat_number || "").toLowerCase().includes(q) ||
        String(b.booking_status || "").toLowerCase().includes(q)
    );
  }, [bookings, search]);

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        String(p.booking_label || "").toLowerCase().includes(q) ||
        String(p.username || "").toLowerCase().includes(q) ||
        String(p.flight_name || "").toLowerCase().includes(q) ||
        String(p.razorpay_order_id || "").toLowerCase().includes(q) ||
        String(p.razorpay_payment_id || "").toLowerCase().includes(q)
    );
  }, [payments, search]);

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Top Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Operations & Control
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Admin Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Approve passengers, manage flights, view bookings, and track revenue.
          </p>
        </div>

        <button
          type="button"
          onClick={loadAdminData}
          disabled={loading}
          className="self-start md:self-auto rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition cursor-pointer"
        >
          {loading ? "Refreshing..." : "Refresh Data"}
        </button>
      </div>

      {/* Overview Cards */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Pending Approvals
            </p>
            <p className="mt-1 text-3xl font-bold text-amber-600">
              {loading ? "—" : pendingUsers.length}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("USERS")}
            className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
          >
            Review →
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Scheduled Flights
            </p>
            <p className="mt-1 text-3xl font-bold text-slate-900">
              {loading ? "—" : flights.length}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("FLIGHTS")}
            className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
          >
            Manage →
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Total Bookings
            </p>
            <p className="mt-1 text-3xl font-bold text-indigo-700">
              {loading ? "—" : bookings.length}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("BOOKINGS")}
            className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
          >
            View →
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Total Paid Amount
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {loading ? "—" : formatINR(periodStats.totalCollected)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("PAYMENTS")}
            className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
          >
            View →
          </button>
        </div>
      </div>

      {/* Daily / Monthly / Yearly Bookings & Amount */}
      <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Daily (Today)
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-sm text-slate-600">
              Bookings:{" "}
              <strong className="text-slate-900">
                {loading ? "—" : periodStats.dailyBookings}
              </strong>
            </span>
            <span className="text-sm font-bold text-emerald-700">
              {loading ? "—" : formatINR(periodStats.dailyAmount)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Monthly (This Month)
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-sm text-slate-600">
              Bookings:{" "}
              <strong className="text-slate-900">
                {loading ? "—" : periodStats.monthlyBookings}
              </strong>
            </span>
            <span className="text-sm font-bold text-emerald-700">
              {loading ? "—" : formatINR(periodStats.monthlyAmount)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Yearly (This Year)
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-sm text-slate-600">
              Bookings:{" "}
              <strong className="text-slate-900">
                {loading ? "—" : periodStats.yearlyBookings}
              </strong>
            </span>
            <span className="text-sm font-bold text-emerald-700">
              {loading ? "—" : formatINR(periodStats.yearlyAmount)}
            </span>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700">
          {statusMsg}
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Tabs & Search */}
      <div className="mt-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1 self-start">
          {[
            ["USERS", `Pending Users (${pendingUsers.length})`],
            ["FLIGHTS", `Flights (${flights.length})`],
            ["BOOKINGS", `Bookings (${bookings.length})`],
            ["PAYMENTS", `Payments (${payments.length})`],
          ].map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                activeTab === tabKey
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search current tab..."
          className="w-full lg:w-72 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
        />
      </div>

      {loading ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading admin data...
        </div>
      ) : activeTab === "USERS" ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">
            Accounts Awaiting Approval
          </h2>

          {filteredUsers.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No pending users found.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredUsers.map((u) => (
                <div
                  key={u.user_id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {u.username}{" "}
                      <span className="font-normal text-slate-500">
                        ({u.email})
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      User ID: #{u.user_id} • Phone: {u.phone || "Not provided"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleUserDecision(u.user_id, "APPROVE")}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUserDecision(u.user_id, "REJECT")}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === "FLIGHTS" ? (
        <div className="mt-6 space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">
              Create New Flight
            </h2>
            <form
              onSubmit={handleCreateFlight}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
            >
              <input
                placeholder="Airline (e.g. INDIGO)"
                value={flightForm.flight_name}
                onChange={(e) =>
                  setFlightForm((prev) => ({
                    ...prev,
                    flight_name: e.target.value,
                  }))
                }
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <input
                placeholder="Origin (e.g. COK)"
                value={flightForm.origin}
                onChange={(e) =>
                  setFlightForm((prev) => ({
                    ...prev,
                    origin: e.target.value,
                  }))
                }
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <input
                placeholder="Destination (e.g. BLR)"
                value={flightForm.destination}
                onChange={(e) =>
                  setFlightForm((prev) => ({
                    ...prev,
                    destination: e.target.value,
                  }))
                }
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <input
                type="date"
                value={flightForm.travel_date}
                onChange={(e) =>
                  setFlightForm((prev) => ({
                    ...prev,
                    travel_date: e.target.value,
                  }))
                }
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Base Fare (₹)"
                value={flightForm.price}
                onChange={(e) =>
                  setFlightForm((prev) => ({
                    ...prev,
                    price: e.target.value,
                  }))
                }
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingFlight}
                className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition cursor-pointer"
              >
                {submittingFlight ? "Saving..." : "Add Flight"}
              </button>
            </form>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">
              Active Flight Schedule
            </h2>
            {filteredFlights.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                No flights match your filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredFlights.map((f) => (
                  <div
                    key={f.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div>
                      <span className="text-sm font-semibold text-slate-900">
                        {f.flight_name}
                      </span>{" "}
                      <span className="text-sm text-slate-600">
                        • {f.origin} → {f.destination}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
                      <span>Date: {f.travel_date}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-800">
                        {formatINR(f.price)}
                      </span>
                      <button
                        type="button"
                        disabled={deletingFlightId === f.id}
                        onClick={() => handleDeleteFlight(f.id)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition cursor-pointer"
                      >
                        {deletingFlightId === f.id ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === "BOOKINGS" ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">
            All Passenger Bookings
          </h2>
          {filteredBookings.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No bookings found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2.5 pr-4">Booking</th>
                    <th className="py-2.5 pr-4">Passenger</th>
                    <th className="py-2.5 pr-4">Flight & Route</th>
                    <th className="py-2.5 pr-4">Seat</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBookings.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-900">
                        #{b.id} {b.pnr ? `• ${b.pnr}` : ""}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        {b.username || b.email || "—"}
                      </td>
                      <td className="py-3 pr-4 text-slate-700">
                        <span className="font-semibold text-slate-900">
                          {b.flight_name}
                        </span>{" "}
                        ({b.origin} → {b.destination})
                      </td>
                      <td className="py-3 pr-4 font-semibold text-slate-900">
                        {b.seat_number || "—"}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                          {b.booking_status || "PENDING"}
                        </span>
                      </td>
                      <td className="py-3 text-xs text-slate-600">
                        {formatDateTime(b.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">
            Payments
          </h2>
          {filteredPayments.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No payment records found.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2.5 pr-4">ID</th>
                    <th className="py-2.5 pr-4">Booking</th>
                    <th className="py-2.5 pr-4">Razorpay Order ID</th>
                    <th className="py-2.5 pr-4">Razorpay Payment ID</th>
                    <th className="py-2.5 pr-4">Amount</th>
                    <th className="py-2.5 pr-4">Is Paid</th>
                    <th className="py-2.5">Created At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayments.map((p) => {
                    const paid = isPaymentPaid(p);
                    return (
                      <tr key={p.id}>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                          {p.id}
                        </td>
                        <td className="py-3 pr-4 text-xs font-medium text-slate-900">
                          {p.booking_label || `Booking #${p.booking_id}`}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                          {p.razorpay_order_id || "-"}
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                          {p.razorpay_payment_id || "-"}
                        </td>
                        <td className="py-3 pr-4 font-semibold text-slate-900">
                          {Number(p.amount || 0).toFixed(2)}
                        </td>
                        <td className="py-3 pr-4">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              paid
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {paid ? "Paid" : "Unpaid"}
                          </span>
                        </td>
                        <td className="py-3 text-xs text-slate-600">
                          {formatDateTime(p.created_at)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

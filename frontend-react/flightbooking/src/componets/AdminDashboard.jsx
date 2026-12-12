import { useEffect, useMemo, useState } from "react";
import axiosInstance from "../axiosinstance";

const SEAT_CATEGORIES = [
  { value: "ECONOMY", label: "ECONOMY" },
  { value: "BUSINESS", label: "BUSINESS" },
  { value: "FIRST", label: "FIRST" },
];

const FLIGHT_STATUSES = ["SCHEDULED", "DEPARTED", "CANCELLED"];

const PAID_STATUSES = new Set([
  "PAID",
  "CAPTURED",
  "SUCCESS",
  "SUCCESSFUL",
  "COMPLETED",
  "VERIFIED",
]);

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
  const status = err?.response?.status;
  const data = err?.response?.data;
  let detail = "";

  if (typeof data === "string") {
    detail = /<!doctype html|<html/i.test(data) ? "" : data.trim();
  } else if (data && typeof data === "object") {
    detail =
      data.detail ||
      data.error ||
      Object.entries(data)
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
        .join(" | ");
  } else {
    detail = err?.message || "";
  }

  return status ? `[${status}] ${detail || fallback}` : detail || fallback;
}

function isPaymentPaid(item) {
  if (typeof item?.is_paid === "boolean") return item.is_paid;
  const s = String(item?.status || item?.payment_status || "")
    .trim()
    .toUpperCase();
  return PAID_STATUSES.has(s);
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

function formatCategoryDisplay(code) {
  const normalized = String(code || "ECONOMY").toUpperCase();
  if (normalized === "FIRST" || normalized === "FIRST_CLASS") return "First Class";
  if (normalized === "BUSINESS") return "Business";
  return "Economy";
}

function buildSeatsFromFlights(flights) {
  const rows = [];
  for (const flight of flights) {
    const flightLabel = `${flight.flight_name || "Flight"} (${flight.origin || ""} → ${flight.destination || ""})`;
    const categories = Array.isArray(flight.seat_categories)
      ? flight.seat_categories
      : [];
    const catMap = new Map(
      categories.map((c) => [String(c.category || "").toUpperCase(), c])
    );

    for (const seat of Array.isArray(flight.seats) ? flight.seats : []) {
      const catCode = String(
        seat.category || seat.seat_category?.category || "ECONOMY"
      ).toUpperCase();
      const catMeta = catMap.get(catCode);

      rows.push({
        id: seat.id,
        flight_id: flight.id,
        flight_label: flightLabel,
        seat_number: seat.seat_number || "—",
        category_code: catCode,
        category_display:
          seat.category_display ||
          catMeta?.category_display ||
          formatCategoryDisplay(catCode),
        price: Number(seat.price ?? catMeta?.price ?? flight.price ?? 0) || 0,
        seat_count: catMeta?.seat_count ?? null,
        is_booked: Boolean(seat.is_booked),
      });
    }
  }
  return rows.sort((a, b) => Number(b.id) - Number(a.id));
}

function AddSeatCard({
  flights,
  seatForm,
  setSeatForm,
  submittingSeat,
  onSubmit,
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Add Seat with Category
          </h2>
          <p className="text-xs text-slate-500">
            Add single or comma-separated seat numbers or generate seats by count.
          </p>
        </div>
        <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
          Seat Inventory
        </span>
      </div>

      <form
        onSubmit={onSubmit}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6"
      >
        <select
          value={seatForm.flight_id}
          onChange={(e) =>
            setSeatForm((prev) => ({ ...prev, flight_id: e.target.value }))
          }
          required
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        >
          {flights.length === 0 ? (
            <option value="">No flights</option>
          ) : (
            flights.map((f) => (
              <option key={f.id} value={f.id}>
                {f.flight_name} ({f.origin} → {f.destination})
              </option>
            ))
          )}
        </select>

        <select
          value={seatForm.seat_category}
          onChange={(e) =>
            setSeatForm((prev) => ({ ...prev, seat_category: e.target.value }))
          }
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
        >
          {SEAT_CATEGORIES.map((cat) => (
            <option key={cat.value} value={cat.value}>
              {cat.label}
            </option>
          ))}
        </select>

        <input
          placeholder="Seat No. (e.g. A1, A2)"
          value={seatForm.seat_number}
          onChange={(e) =>
            setSeatForm((prev) => ({ ...prev, seat_number: e.target.value }))
          }
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        />

        <input
          type="number"
          min="1"
          max="100"
          placeholder="Seat Count"
          value={seatForm.seat_count}
          disabled={Boolean(seatForm.seat_number.trim())}
          onChange={(e) =>
            setSeatForm((prev) => ({ ...prev, seat_count: e.target.value }))
          }
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-100 focus:border-indigo-500 focus:outline-none"
        />

        <input
          type="number"
          step="0.01"
          placeholder="Price ₹"
          value={seatForm.price}
          onChange={(e) =>
            setSeatForm((prev) => ({ ...prev, price: e.target.value }))
          }
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        />

        <button
          type="submit"
          disabled={submittingSeat || flights.length === 0}
          className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer"
        >
          {submittingSeat ? "Adding..." : "Add Seat"}
        </button>
      </form>
    </div>
  );
}

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState("USERS");
  const [search, setSearch] = useState("");
  const [pendingUsers, setPendingUsers] = useState([]);
  const [flights, setFlights] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [payments, setPayments] = useState([]);

  const [bookedFilter, setBookedFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [flightFilter, setFlightFilter] = useState("ALL");
  const [selectedSeatId, setSelectedSeatId] = useState(null);

  const [flightForm, setFlightForm] = useState({
    flight_name: "",
    origin: "",
    destination: "",
    travel_date: "",
    departure_time: "",
  });

  const [seatForm, setSeatForm] = useState({
    flight_id: "",
    seat_category: "ECONOMY",
    seat_number: "",
    seat_count: "1",
    price: "",
  });

  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submittingFlight, setSubmittingFlight] = useState(false);
  const [submittingSeat, setSubmittingSeat] = useState(false);
  const [deletingFlightId, setDeletingFlightId] = useState(null);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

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
      const flightList = extractList(flightsRes.data, ["flights"]);
      setPendingUsers(extractList(usersRes.data, ["pending_users", "users"]));
      setFlights(flightList);
      setBookings(extractList(bookingsRes.data, ["bookings"]));
      setPayments(extractList(paymentsRes.data, ["payments"]));

      setSeatForm((prev) => ({
        ...prev,
        flight_id:
          prev.flight_id || (flightList[0]?.id ? String(flightList[0].id) : ""),
      }));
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

  const seats = useMemo(() => buildSeatsFromFlights(flights), [flights]);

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
      const payload = {
        flight_name: flightForm.flight_name.trim(),
        origin: flightForm.origin.trim().toUpperCase(),
        destination: flightForm.destination.trim().toUpperCase(),
        travel_date: flightForm.travel_date,
        ...(flightForm.departure_time
          ? { departure_time: flightForm.departure_time }
          : {}),
      };
      const res = await axiosInstance.post("/admin/flights/", payload);
      const created = res.data;
      setFlights((prev) => [created, ...prev]);
      if (created?.id) {
        setSeatForm((prev) => ({ ...prev, flight_id: String(created.id) }));
      }
      setFlightForm({
        flight_name: "",
        origin: "",
        destination: "",
        travel_date: "",
        departure_time: "",
      });
      setStatusMsg("New flight added successfully.");
    } catch (err) {
      setError(formatApiError(err, "Could not create flight."));
    } finally {
      setSubmittingFlight(false);
    }
  };

  const handleAddSeatWithCategory = async (e) => {
    e.preventDefault();
    setError("");
    setStatusMsg("");

    const flightId = Number(seatForm.flight_id);
    if (!flightId) {
      setError("Please select a flight.");
      return;
    }

    const rawSeats = seatForm.seat_number
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    const countNum = Number(seatForm.seat_count);
    const hasPrice = seatForm.price !== "";
    const parsedPrice = hasPrice ? Number(seatForm.price) : undefined;

    if (rawSeats.length === 0 && (!Number.isInteger(countNum) || countNum < 1)) {
      setError(
        "Enter seat number(s) (e.g. A1, A2) or a seat count of 1 or more."
      );
      return;
    }

    if (hasPrice && (!Number.isFinite(parsedPrice) || parsedPrice <= 0)) {
      setError("Seat price must be a positive number.");
      return;
    }

    const payload = {
      flight: flightId,
      flight_id: flightId,
      seat_category: seatForm.seat_category,
      category: seatForm.seat_category,
      ...(rawSeats.length > 0
        ? { seat_numbers: rawSeats }
        : { seat_count: countNum }),
      ...(hasPrice ? { price: parsedPrice, fare: parsedPrice } : {}),
    };

    setSubmittingSeat(true);
    try {
      let res;
      try {
        res = await axiosInstance.post(
          `/admin/flights/${flightId}/seats/`,
          payload
        );
      } catch (firstErr) {
        if (firstErr?.response?.status === 404) {
          res = await axiosInstance.post("/admin/seats/", payload);
        } else {
          throw firstErr;
        }
      }

      if (res?.data?.flight) {
        setFlights((prev) =>
          prev.map((f) => (f.id === flightId ? res.data.flight : f))
        );
      } else {
        await loadAdminData();
      }

      setStatusMsg(
        res?.data?.message ||
          (rawSeats.length > 0
            ? `Added seat(s) ${rawSeats.join(", ")} (${seatForm.seat_category}) to flight #${flightId}.`
            : `Added ${countNum} ${seatForm.seat_category} seat(s) to flight #${flightId}.`)
      );
      setSeatForm((prev) => ({
        ...prev,
        seat_number: "",
        seat_count: "1",
        price: "",
      }));
    } catch (err) {
      setError(formatApiError(err, "Could not add seat with category."));
    } finally {
      setSubmittingSeat(false);
    }
  };

  const handleFlightStatusChange = async (flightId, nextStatus) => {
    setError("");
    setStatusMsg("");
    setUpdatingStatusId(flightId);
    try {
      const res = await axiosInstance.patch(
        `/admin/flights/${flightId}/status/`,
        { status: nextStatus }
      );
      const updated = res.data || {};
      setFlights((prev) =>
        prev.map((f) => (f.id === flightId ? { ...f, ...updated } : f))
      );

      if (nextStatus === "CANCELLED") {
        await loadAdminData();
        setStatusMsg(
          `Flight #${flightId} cancelled. Cancelled bookings: ${updated.cancelled_bookings ?? 0}, Refunds issued: ${updated.refunds_created ?? 0}.`
        );
      } else {
        setStatusMsg(`Flight #${flightId} status updated to ${nextStatus}.`);
      }
    } catch (err) {
      setError(formatApiError(err, "Could not update flight status."));
    } finally {
      setUpdatingStatusId(null);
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
      (b) =>
        !["CANCELLED", "CANCELLED_BY_AIRLINE"].includes(
          String(b.booking_status || "").toUpperCase()
        )
    );
    const paidPayments = payments.filter(isPaymentPaid);

    const sumPaid = (predicate) =>
      paidPayments
        .filter((p) => predicate(parseDateSafe(p.created_at)))
        .reduce((acc, p) => acc + Number(p.amount || 0), 0);

    return {
      dailyBookings: activeBookings.filter((b) =>
        sameDay(parseDateSafe(b.created_at))
      ).length,
      monthlyBookings: activeBookings.filter((b) =>
        sameMonth(parseDateSafe(b.created_at))
      ).length,
      yearlyBookings: activeBookings.filter((b) =>
        sameYear(parseDateSafe(b.created_at))
      ).length,
      dailyAmount: sumPaid(sameDay),
      monthlyAmount: sumPaid(sameMonth),
      yearlyAmount: sumPaid(sameYear),
      totalCollected: paidPayments.reduce(
        (acc, p) => acc + Number(p.amount || 0),
        0
      ),
    };
  }, [bookings, payments]);

  const q = search.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    if (!q) return pendingUsers;
    return pendingUsers.filter(
      (u) =>
        u.username?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        String(u.phone || "").toLowerCase().includes(q)
    );
  }, [pendingUsers, q]);

  const filteredFlights = useMemo(() => {
    if (!q) return flights;
    return flights.filter(
      (f) =>
        f.flight_name?.toLowerCase().includes(q) ||
        f.origin?.toLowerCase().includes(q) ||
        f.destination?.toLowerCase().includes(q) ||
        String(f.status || "").toLowerCase().includes(q)
    );
  }, [flights, q]);

  const filteredSeats = useMemo(() => {
    return seats.filter((s) => {
      if (bookedFilter === "YES" && !s.is_booked) return false;
      if (bookedFilter === "NO" && s.is_booked) return false;
      if (categoryFilter !== "ALL" && s.category_code !== categoryFilter) {
        return false;
      }
      if (flightFilter !== "ALL" && String(s.flight_id) !== String(flightFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        String(s.id).includes(q) ||
        s.flight_label.toLowerCase().includes(q) ||
        s.seat_number.toLowerCase().includes(q) ||
        s.category_display.toLowerCase().includes(q)
      );
    });
  }, [seats, bookedFilter, categoryFilter, flightFilter, q]);

  const selectedSeat = useMemo(
    () => seats.find((s) => s.id === selectedSeatId) || null,
    [seats, selectedSeatId]
  );

  const filteredBookings = useMemo(() => {
    if (!q) return bookings;
    return bookings.filter(
      (b) =>
        String(b.pnr || "").toLowerCase().includes(q) ||
        String(b.username || "").toLowerCase().includes(q) ||
        String(b.flight_name || "").toLowerCase().includes(q) ||
        String(b.seat_number || "").toLowerCase().includes(q) ||
        String(b.booking_status || "").toLowerCase().includes(q)
    );
  }, [bookings, q]);

  const filteredPayments = useMemo(() => {
    if (!q) return payments;
    return payments.filter(
      (p) =>
        String(p.booking_label || "").toLowerCase().includes(q) ||
        String(p.username || "").toLowerCase().includes(q) ||
        String(p.flight_name || "").toLowerCase().includes(q) ||
        String(p.razorpay_order_id || "").toLowerCase().includes(q) ||
        String(p.razorpay_payment_id || "").toLowerCase().includes(q)
    );
  }, [payments, q]);

  const kpiCards = [
    {
      label: "Pending Approvals",
      value: loading ? "—" : pendingUsers.length,
      valueClass: "text-amber-600",
      tab: "USERS",
      action: "Review →",
    },
    {
      label: "Scheduled Flights",
      value: loading ? "—" : flights.length,
      valueClass: "text-slate-900",
      tab: "FLIGHTS",
      action: "Manage →",
    },
    {
      label: "Total Bookings",
      value: loading ? "—" : bookings.length,
      valueClass: "text-indigo-700",
      tab: "BOOKINGS",
      action: "View →",
    },
    {
      label: "Total Paid Amount",
      value: loading ? "—" : formatINR(periodStats.totalCollected),
      valueClass: "text-emerald-700",
      tab: "PAYMENTS",
      action: "View →",
    },
  ];

  const periodCards = [
    {
      title: "Daily (Today)",
      count: periodStats.dailyBookings,
      amount: periodStats.dailyAmount,
    },
    {
      title: "Monthly (This Month)",
      count: periodStats.monthlyBookings,
      amount: periodStats.monthlyAmount,
    },
    {
      title: "Yearly (This Year)",
      count: periodStats.yearlyBookings,
      amount: periodStats.yearlyAmount,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {/* Top Bar */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-center md:justify-between">
        <div>
          <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Operations & Control
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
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
          className="self-start rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-50 transition cursor-pointer md:self-auto"
        >
          {loading ? "Refreshing..." : "Refresh Data"}
        </button>
      </div>

      {/* Overview Cards */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {card.label}
              </p>
              <p className={`mt-1 text-2xl font-bold ${card.valueClass}`}>
                {card.value}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab(card.tab)}
              className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
            >
              {card.action}
            </button>
          </div>
        ))}
      </div>

      {/* Daily / Monthly / Yearly Summary */}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        {periodCards.map((item) => (
          <div
            key={item.title}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              {item.title}
            </p>
            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-sm text-slate-600">
                Bookings:{" "}
                <strong className="text-slate-900">
                  {loading ? "—" : item.count}
                </strong>
              </span>
              <span className="text-sm font-bold text-emerald-700">
                {loading ? "—" : formatINR(item.amount)}
              </span>
            </div>
          </div>
        ))}
      </div>

      {statusMsg && (
        <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Tabs & Search */}
      <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex flex-wrap self-start rounded-xl bg-slate-100 p-1">
          {[
            ["USERS", `Pending Users (${pendingUsers.length})`],
            ["FLIGHTS", `Flights (${flights.length})`],
            ["SEATS", `Seats (${seats.length})`],
            ["BOOKINGS", `Bookings (${bookings.length})`],
            ["PAYMENTS", `Payments (${payments.length})`],
          ].map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                activeTab === tabKey
                  ? "bg-white text-slate-900 shadow-2xs"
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
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none lg:w-72"
        />
      </div>

      {loading ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading admin data...
        </div>
      ) : activeTab === "USERS" ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h2 className="mb-4 text-lg font-semibold text-slate-900">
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
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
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
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              Create New Flight
            </h2>
            <form
              onSubmit={handleCreateFlight}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6"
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
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <input
                placeholder="Origin (e.g. COK)"
                value={flightForm.origin}
                onChange={(e) =>
                  setFlightForm((prev) => ({ ...prev, origin: e.target.value }))
                }
                required
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm uppercase text-slate-900 focus:border-sky-500 focus:outline-none"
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
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm uppercase text-slate-900 focus:border-sky-500 focus:outline-none"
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
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <input
                type="time"
                value={flightForm.departure_time}
                onChange={(e) =>
                  setFlightForm((prev) => ({
                    ...prev,
                    departure_time: e.target.value,
                  }))
                }
                className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingFlight}
                className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition cursor-pointer"
              >
                {submittingFlight ? "Saving..." : "Add Flight"}
              </button>
            </form>
          </div>

          <AddSeatCard
            flights={flights}
            seatForm={seatForm}
            setSeatForm={setSeatForm}
            submittingSeat={submittingSeat}
            onSubmit={handleAddSeatWithCategory}
          />

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">
              Active Flight Schedule
            </h2>
            {filteredFlights.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                No flights match your filter.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredFlights.map((f) => {
                  const categories = Array.isArray(f.seat_categories)
                    ? f.seat_categories
                    : [];
                  return (
                    <div
                      key={f.id}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {f.flight_name}
                          </span>
                          <span className="text-sm text-slate-600">
                            • {f.origin} → {f.destination}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              f.status === "CANCELLED"
                                ? "bg-rose-100 text-rose-700"
                                : f.status === "DEPARTED"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            {f.status || "SCHEDULED"}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {categories.length === 0 ? (
                            <span className="text-xs text-slate-400">
                              No seat categories configured
                            </span>
                          ) : (
                            categories.map((cat) => (
                              <span
                                key={cat.id ?? cat.category}
                                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
                              >
                                <strong>{cat.category_display || cat.category}</strong>:{" "}
                                {cat.available_seats ?? cat.seat_count}/
                                {cat.seat_count} • {formatINR(cat.price)}
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
                        <span>
                          Date: {f.travel_date}
                          {f.departure_time ? ` (${f.departure_time})` : ""}
                        </span>
                        <select
                          value={f.status || "SCHEDULED"}
                          disabled={updatingStatusId === f.id}
                          onChange={(e) =>
                            handleFlightStatusChange(f.id, e.target.value)
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-sky-500 focus:outline-none"
                        >
                          {FLIGHT_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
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
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === "SEATS" ? (
        <div className="mt-6 space-y-6">
          <AddSeatCard
            flights={flights}
            seatForm={seatForm}
            setSeatForm={setSeatForm}
            submittingSeat={submittingSeat}
            onSubmit={handleAddSeatWithCategory}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-3">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-slate-900">
                  Seat Inventory
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={flightFilter}
                    onChange={(e) => setFlightFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  >
                    <option value="ALL">All Flights</option>
                    {flights.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.flight_name} ({f.origin} → {f.destination})
                      </option>
                    ))}
                  </select>
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  >
                    <option value="ALL">All Categories</option>
                    {SEAT_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={bookedFilter}
                    onChange={(e) => setBookedFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="NO">Available</option>
                    <option value="YES">Booked</option>
                  </select>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                    {filteredSeats.length} seat(s)
                  </span>
                </div>
              </div>

              {filteredSeats.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No seats match your filter.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {filteredSeats.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedSeatId(s.id)}
                      className={`rounded-xl border p-3 text-left text-xs transition cursor-pointer ${
                        selectedSeatId === s.id
                          ? "border-indigo-500 bg-indigo-50/70"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold text-slate-900">
                        <span>{s.seat_number}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            s.is_booked
                              ? "bg-rose-100 text-rose-700"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {s.is_booked ? "BOOKED" : "OPEN"}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600">{s.category_display}</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {formatINR(s.price)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900">
                Seat Details
              </h3>
              {selectedSeat ? (
                <div className="mt-3 space-y-2 text-xs text-slate-700">
                  <p>
                    <strong>Seat:</strong> {selectedSeat.seat_number}
                  </p>
                  <p>
                    <strong>Flight:</strong> {selectedSeat.flight_label}
                  </p>
                  <p>
                    <strong>Category:</strong> {selectedSeat.category_display}
                  </p>
                  <p>
                    <strong>Price:</strong> {formatINR(selectedSeat.price)}
                  </p>
                  <p>
                    <strong>Booked:</strong>{" "}
                    {selectedSeat.is_booked ? "Yes" : "No"}
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500">
                  Click a seat card to inspect details.
                </p>
              )}
            </div>
          </div>
        </div>
      ) : activeTab === "BOOKINGS" ? (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h2 className="mb-4 text-lg font-semibold text-slate-900">
            All Bookings
          </h2>
          {filteredBookings.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No bookings match your search.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {filteredBookings.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {b.pnr || `#${b.id}`} • {b.flight_name} ({b.origin} →{" "}
                      {b.destination})
                    </p>
                    <p className="text-slate-500">
                      Passenger: {b.username || "—"} • Seat:{" "}
                      {b.seat_number || "—"} • Created:{" "}
                      {formatDateTime(b.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 font-semibold">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-800">
                      {b.booking_status}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                      {formatINR(b.price)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h2 className="mb-4 text-lg font-semibold text-slate-900">
            Payment Records
          </h2>
          {filteredPayments.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              No payments match your search.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {filteredPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {p.booking_label || `Payment #${p.id}`} •{" "}
                      {formatINR(p.amount)}
                    </p>
                    <p className="font-mono text-slate-500">
                      Order: {p.razorpay_order_id || "—"} | Payment:{" "}
                      {p.razorpay_payment_id || "—"}
                    </p>
                  </div>
                  <span
                    className={`self-start rounded-full px-2.5 py-1 font-semibold sm:self-auto ${ 
                      isPaymentPaid(p)
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {isPaymentPaid(p) ? "PAID" : "PENDING"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axiosInstance from "../axiosinstance";
import { useAuth } from "./Authprovider";

function buildRows(seats = []) {
  const parsed = seats.map((s) => {
    const m = String(s.seat_number).match(/^(\d+)\s*([A-Za-z]+)$/);
    return m ? { seat: s, row: Number(m[1]), col: m[2].toUpperCase() } : null;
  });

  let items;
  if (parsed.every(Boolean)) {
    items = parsed;
  } else {
    const letters = ["A", "B", "C", "D", "E", "F"];
    items = seats.map((s, i) => ({
      seat: s,
      row: Math.floor(i / 6) + 1,
      col: letters[i % 6],
    }));
  }

  const cols = [...new Set(items.map((i) => i.col))].sort();
  const byRow = new Map();
  items.forEach(({ seat, row, col }) => {
    if (!byRow.has(row)) byRow.set(row, {});
    byRow.get(row)[col] = seat;
  });

  const rows = [...byRow.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([row, map]) => ({ row, seats: map }));

  return { rows, cols };
}

function formatFlightTime(flight) {
  const raw =
    flight.departure_time ||
    flight.depart_time ||
    flight.time ||
    flight.departure ||
    "";
  if (!raw) return "Schedule TBA";

  const timeMatch = String(raw).match(/(\d{2}:\d{2})/);
  return timeMatch ? timeMatch[1] : String(raw);
}

function formatArrivalTime(flight) {
  const raw = flight.arrival_time || flight.arrive_time || flight.arrival || "";
  if (!raw) return "—";
  const timeMatch = String(raw).match(/(\d{2}:\d{2})/);
  return timeMatch ? timeMatch[1] : String(raw);
}

/* ---------- Icons ---------- */

function PlaneIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
    </svg>
  );
}

function SeatIcon({ className }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="5" y="1" width="22" height="20" rx="7" fill="currentColor" />
      <rect x="1" y="16" width="30" height="14" rx="6" fill="currentColor" />
    </svg>
  );
}

/* ---------- Seat map ---------- */

function Seat({ seat, selected, busy, onSelect }) {
  const booked = seat.is_booked;

  const tone = booked
    ? "text-slate-200 cursor-not-allowed"
    : selected
      ? "text-red-500"
      : "text-sky-400 hover:text-sky-600 cursor-pointer";

  return (
    <button
      type="button"
      disabled={booked || busy}
      onClick={() => onSelect(seat)}
      aria-label={`Seat ${seat.seat_number}${booked ? ", booked" : ""}${
        selected ? ", selected" : ""
      }`}
      aria-pressed={selected}
      title={`${seat.seat_number} • ${seat.category_display || seat.category} • ₹${seat.price}${
        booked ? " • Booked" : ""
      }`}
      className={`h-9 w-9 sm:h-10 sm:w-10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-lg ${tone}`}
    >
      <SeatIcon className="h-full w-full" />
    </button>
  );
}

function SeatMap({ flight, selectedSeatIds, busySeats, onSelect }) {
  const { rows, cols } = useMemo(
    () => buildRows(flight.seats || []),
    [flight.seats]
  );

  const aisleAfter = Math.ceil(cols.length / 2);

  const categoryOf = (r) => {
    const first = Object.values(r.seats)[0];
    return first?.category;
  };
  const labelOf = (r) => {
    const first = Object.values(r.seats)[0];
    return first?.category_display || first?.category || "Cabin";
  };

  return (
    <div className="mx-auto w-full max-w-xs rounded-t-[3rem] rounded-b-2xl border-x-4 border-t-4 border-b border-sky-100 bg-sky-50/60 px-4 pb-6 pt-6 shadow-inner">
      <p className="mb-2 text-center text-[11px] font-medium text-slate-400">
        Front of aircraft (cockpit)
      </p>
      {rows.map((r, idx) => {
        const newCabin =
          idx === 0 || categoryOf(rows[idx - 1]) !== categoryOf(r);
        return (
          <div key={r.row}>
            {newCabin && (
              <div
                className={`flex items-center gap-2 ${
                  idx === 0 ? "mt-3" : "mt-8"
                } mb-1`}
              >
                <span className="h-px flex-1 bg-sky-200" />
                <span className="rounded-full bg-sky-600 px-3 py-0.5 text-[11px] font-semibold text-white">
                  {labelOf(r)}
                </span>
                <span className="h-px flex-1 bg-sky-200" />
              </div>
            )}
            <div className="mt-2 flex items-center justify-center gap-1.5 sm:gap-2">
              {cols.map((c, i) => (
                <div key={c} className="flex items-center">
                  {i === aisleAfter && (
                    <span className="w-5 sm:w-7 text-center text-[10px] font-medium text-slate-400">
                      {r.row}
                    </span>
                  )}
                  {r.seats[c] ? (
                    <Seat
                      seat={r.seats[c]}
                      selected={selectedSeatIds.includes(r.seats[c].id)}
                      busy={busySeats.includes(r.seats[c].id)}
                      onSelect={onSelect}
                    />
                  ) : (
                    <span className="h-9 w-9 sm:h-10 sm:w-10" />
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Legend() {
  const items = [
    ["text-sky-400", "Available"],
    ["text-red-500", "Selected"],
    ["text-slate-200", "Booked"],
  ];
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-600">
      {items.map(([color, label]) => (
        <span key={label} className="flex items-center gap-1.5">
          <SeatIcon className={`h-5 w-5 ${color}`} />
          {label}
        </span>
      ))}
    </div>
  );
}

const fieldCls =
  "mt-0.5 w-full bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none";

function FilterField({ label, children }) {
  return (
    <label className="flex flex-col justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 transition focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-200">
      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      {children}
    </label>
  );
}

/* ---------- Page ---------- */

export default function FlightSearch() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [searchParams] = useSearchParams();

  // Prefill from the home search (/flights?from=..&to=..&date=..)
  const [filters, setFilters] = useState({
    origin: searchParams.get("from") || "",
    destination: searchParams.get("to") || "",
    travel_date: searchParams.get("date") || "",
  });
  const [flights, setFlights] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeFlightId, setActiveFlightId] = useState(null);
  const [busySeats, setBusySeats] = useState([]);
  const [selectedByFlight, setSelectedByFlight] = useState({});
  const [error, setError] = useState("");

  const fetchFlights = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError("");
    setActiveFlightId(null);

    try {
      const params = {};
      if (filters.origin.trim()) {
        params.origin = filters.origin.trim().toUpperCase();
      }
      if (filters.destination.trim()) {
        params.destination = filters.destination.trim().toUpperCase();
      }
      if (filters.travel_date) {
        params.travel_date = filters.travel_date;
      }

      const res = await axiosInstance.get("/flights/search/", { params });
      setFlights(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setError(err.response?.data?.detail || "Could not load flights.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFlights();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenFlightSeats = (flightId) => {
    setError("");
    setActiveFlightId((prev) => (prev === flightId ? null : flightId));
  };

  const handleSelectSeat = (flightId, seat) => {
    setError("");
    setSelectedByFlight((prev) => {
      const current = prev[flightId] || [];
      const exists = current.some((s) => s.id === seat.id);
      const next = exists
        ? current.filter((s) => s.id !== seat.id)
        : [...current, seat];
      return { ...prev, [flightId]: next };
    });
  };

  const handleBookSeats = async (flightId, seatsToBook) => {
    if (!seatsToBook || seatsToBook.length === 0) return;

    if (!isAuthenticated) {
      navigate("/login", { state: { from: "/flights" } });
      return;
    }

    const seatIds = seatsToBook.map((s) => s.id);
    setBusySeats(seatIds);
    setError("");

    try {
      const res = await axiosInstance.post("/bookings/", {
        flight: flightId,
        seats: seatIds,
      });
      setSelectedByFlight((prev) => ({ ...prev, [flightId]: [] }));
      setActiveFlightId(null);
      navigate("/bookings", {
        state: { createdBookings: res.data, proceedToPayment: true },
      });
    } catch (err) {
      if (err.response?.status === 401) {
        navigate("/login", { state: { from: "/flights" } });
        return;
      }
      const data = err.response?.data;
      setError(
        typeof data === "string"
          ? data
          : data?.detail ||
              data?.error ||
              JSON.stringify(data || "Could not complete booking.")
      );
    } finally {
      setBusySeats([]);
    }
  };

  const visibleFlights = useMemo(() => {
    if (!activeFlightId) return flights;
    return flights.filter((f) => f.id === activeFlightId);
  }, [flights, activeFlightId]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            Search flights
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {activeFlightId
              ? "Pick your seats and confirm the booking."
              : "Choose a flight to see its seats."}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {!isAuthenticated && (
            <button
              type="button"
              onClick={() => navigate("/login", { state: { from: "/flights" } })}
              className="cursor-pointer rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50"
            >
              Login to book
            </button>
          )}
          {activeFlightId && (
            <button
              type="button"
              onClick={() => setActiveFlightId(null)}
              className="cursor-pointer rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50"
            >
              ← All flights
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      {!activeFlightId && (
        <form
          onSubmit={fetchFlights}
          className="mt-5 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[1fr_1fr_1fr_auto]"
        >
          <FilterField label="From">
            <input
              placeholder="e.g. COK"
              value={filters.origin}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, origin: e.target.value }))
              }
              className={fieldCls}
            />
          </FilterField>
          <FilterField label="To">
            <input
              placeholder="e.g. BLR"
              value={filters.destination}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, destination: e.target.value }))
              }
              className={fieldCls}
            />
          </FilterField>
          <FilterField label="Date">
            <input
              type="date"
              value={filters.travel_date}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, travel_date: e.target.value }))
              }
              className={fieldCls}
            />
          </FilterField>
          <button
            type="submit"
            disabled={loading}
            className="cursor-pointer rounded-xl bg-gradient-to-r from-red-600 to-red-700 px-6 py-3 text-sm font-bold text-white shadow-md shadow-red-700/25 transition hover:from-red-700 hover:to-red-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Searching..." : "Search"}
          </button>
        </form>
      )}

      {error && (
        <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Results */}
      {loading ? (
        <div className="mt-5 space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : visibleFlights.length === 0 ? (
        <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <PlaneIcon className="h-6 w-6 rotate-45" />
          </span>
          <h2 className="mt-3 text-base font-bold text-slate-900">No flights found</h2>
          <p className="mt-1 text-sm text-slate-500">
            Try a different route or date, or clear the filters.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {visibleFlights.map((flight) => {
            const isFocused = activeFlightId === flight.id;
            const availableCount = Array.isArray(flight.seats)
              ? flight.seats.filter((s) => !s.is_booked).length
              : 0;
            const selectedSeats = selectedByFlight[flight.id] || [];
            const selectedSeatIds = selectedSeats.map((s) => s.id);
            const totalFare = selectedSeats.reduce(
              (sum, s) => sum + Number(s.price || 0),
              0
            );
            const isBookingThisFlight =
              selectedSeats.length > 0 &&
              selectedSeats.every((s) => busySeats.includes(s.id));

            return (
              <article
                key={flight.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenFlightSeats(flight.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleOpenFlightSeats(flight.id);
                    }
                  }}
                  className="flex cursor-pointer flex-col gap-3 px-4 py-3 transition hover:bg-slate-50/80 sm:flex-row sm:items-center sm:gap-5"
                >
                  {/* Airline */}
                  <div className="flex items-center gap-2.5 sm:w-44">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                      <PlaneIcon className="h-4 w-4 rotate-45" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {flight.flight_name}
                      </p>
                      {flight.flight_number && (
                        <p className="font-mono text-[11px] text-slate-500">
                          {flight.flight_number}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Route */}
                  <div className="flex flex-1 items-center gap-3">
                    <div>
                      <p className="text-lg font-extrabold leading-tight text-slate-900">
                        {formatFlightTime(flight)}
                      </p>
                      <p className="text-xs font-medium text-slate-500">{flight.origin}</p>
                    </div>
                    <div className="flex flex-1 flex-col items-center">
                      <div className="flex w-full items-center gap-1.5">
                        <span className="h-px flex-1 bg-slate-300" />
                        <PlaneIcon className="h-4 w-4 rotate-90 text-sky-600" />
                        <span className="h-px flex-1 bg-slate-300" />
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{flight.travel_date}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-extrabold leading-tight text-slate-900">
                        {formatArrivalTime(flight)}
                      </p>
                      <p className="text-xs font-medium text-slate-500">{flight.destination}</p>
                    </div>
                  </div>

                  {/* Price + action */}
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <p className="text-xs font-medium text-slate-500 sm:text-right">
                      {availableCount} seat{availableCount === 1 ? "" : "s"} left
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenFlightSeats(flight.id);
                      }}
                      className="cursor-pointer rounded-full bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600"
                    >
                      {isFocused ? "Back to list" : "Select seats"}
                    </button>
                  </div>
                </div>

                {isFocused && (
                  <div className="border-t border-slate-100 bg-slate-50/60 p-4">
                    {Array.isArray(flight.seats) && flight.seats.length > 0 ? (
                      <div className="grid gap-5 md:grid-cols-[1fr_17rem] md:items-start">
                        <div className="max-h-[32rem] overflow-y-auto rounded-xl border border-slate-200/70 bg-white p-4">
                          <SeatMap
                            flight={flight}
                            selectedSeatIds={selectedSeatIds}
                            busySeats={busySeats}
                            onSelect={(seat) => handleSelectSeat(flight.id, seat)}
                          />
                        </div>

                        <div className="space-y-3 md:sticky md:top-20">
                          <Legend />

                          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
                            {selectedSeats.length > 0 ? (
                              <>
                                <div className="flex items-center justify-between">
                                  <p className="text-xs text-slate-500">
                                    Selected seats ({selectedSeats.length})
                                  </p>
                                  <button
                                    type="button"
                                    disabled={isBookingThisFlight}
                                    onClick={() =>
                                      setSelectedByFlight((prev) => ({
                                        ...prev,
                                        [flight.id]: [],
                                      }))
                                    }
                                    className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800"
                                  >
                                    Clear
                                  </button>
                                </div>

                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {selectedSeats.map((s) => (
                                    <span
                                      key={s.id}
                                      className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-bold text-red-600"
                                    >
                                      {s.seat_number}
                                      <button
                                        type="button"
                                        disabled={isBookingThisFlight}
                                        onClick={() => handleSelectSeat(flight.id, s)}
                                        aria-label={`Remove seat ${s.seat_number}`}
                                        className="cursor-pointer text-red-600 hover:text-red-800"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))}
                                </div>

                                <p className="mt-2.5 text-xs text-slate-600">
                                  {selectedSeats
                                    .map((s) => s.category_display || s.category)
                                    .filter((v, i, arr) => arr.indexOf(v) === i)
                                    .join(", ")}
                                </p>

                                <p className="mt-2 text-lg font-extrabold text-slate-900">
                                  Total: ₹{totalFare}
                                </p>

                                <button
                                  type="button"
                                  disabled={isBookingThisFlight}
                                  onClick={() => handleBookSeats(flight.id, selectedSeats)}
                                  className="mt-3 w-full cursor-pointer rounded-full bg-gradient-to-r from-red-600 to-red-700 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-red-700/25 transition hover:from-red-700 hover:to-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isBookingThisFlight
                                    ? "Booking..."
                                    : isAuthenticated
                                      ? `Confirm & proceed to payment (${selectedSeats.length})`
                                      : `Login to confirm (${selectedSeats.length})`}
                                </button>
                              </>
                            ) : (
                              <p className="text-slate-500">
                                Select one or more available seats to see details.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No seats listed for this flight yet.
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
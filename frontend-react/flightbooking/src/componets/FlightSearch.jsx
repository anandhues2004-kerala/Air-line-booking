import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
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

function SeatIcon({ className }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="5" y="1" width="22" height="20" rx="7" fill="currentColor" />
      <rect x="1" y="16" width="30" height="14" rx="6" fill="currentColor" />
    </svg>
  );
}

function Seat({ seat, selected, busy, onSelect }) {
  const booked = seat.is_booked;

  const tone = booked
    ? "text-[#dcd8ea] cursor-not-allowed"
    : selected
      ? "text-[#f0506e]"
      : "text-[#9b7fcf] hover:text-[#7f5fbb] cursor-pointer";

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
      className={`h-9 w-9 sm:h-10 sm:w-10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7f5fbb] rounded-lg ${tone}`}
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
    <div className="mx-auto w-full max-w-xs rounded-t-[3rem] rounded-b-2xl border-x-4 border-t-4 border-b border-[#e3dff0] bg-[#f8f4ff] px-4 pb-6 pt-6 shadow-inner">
      <p className="mb-2 text-center text-[11px] font-medium text-[#a59bc4]">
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
                <span className="h-px flex-1 bg-[#d8d1ec]" />
                <span className="rounded-full bg-[#9b7fcf] px-3 py-0.5 text-[11px] font-semibold text-white">
                  {labelOf(r)}
                </span>
                <span className="h-px flex-1 bg-[#d8d1ec]" />
              </div>
            )}
            <div className="mt-2 flex items-center justify-center gap-1.5 sm:gap-2">
              {cols.map((c, i) => (
                <div key={c} className="flex items-center">
                  {i === aisleAfter && (
                    <span className="w-5 sm:w-7 text-center text-[10px] font-medium text-[#b9b0d3]">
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
    ["text-[#9b7fcf]", "Available"],
    ["text-[#f0506e]", "Selected"],
    ["text-[#dcd8ea]", "Booked"],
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

export default function FlightSearch() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();

  const [filters, setFilters] = useState({
    origin: "",
    destination: "",
    travel_date: "",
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
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Search Flights</h1>
          <p className="mt-1 text-sm text-slate-500">
            {activeFlightId
              ? "Select your seat(s) for this flight and confirm booking."
              : "Browse available flights, click a flight to view seats, and confirm your booking."}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {!isAuthenticated && (
            <button
              type="button"
              onClick={() => navigate("/login", { state: { from: "/flights" } })}
              className="rounded-lg bg-sky-600 hover:bg-sky-700 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              Login to Book
            </button>
          )}
          {activeFlightId && (
            <button
              type="button"
              onClick={() => setActiveFlightId(null)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
            >
              ← All Flights
            </button>
          )}
        </div>
      </div>

      {!activeFlightId && (
        <form
          onSubmit={fetchFlights}
          className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm grid grid-cols-1 sm:grid-cols-4 gap-3"
        >
          <input
            placeholder="Origin (e.g. COK)"
            value={filters.origin}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, origin: e.target.value }))
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
          <input
            placeholder="Destination (e.g. BLR)"
            value={filters.destination}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, destination: e.target.value }))
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
          <input
            type="date"
            value={filters.travel_date}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, travel_date: e.target.value }))
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition cursor-pointer"
          >
            {loading ? "Searching..." : "Search Flights"}
          </button>
        </form>
      )}

      {error && (
        <div className="mt-6 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Searching available flights...
        </div>
      ) : visibleFlights.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No flights found for your search criteria.
        </div>
      ) : (
        <div className="mt-6 space-y-4">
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
              <div
                key={flight.id}
                className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden"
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
                  className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-slate-50/80 transition cursor-pointer"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-bold text-slate-900">
                        {flight.flight_name}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {flight.origin} → {flight.destination}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Date:{" "}
                      <span className="font-semibold text-slate-800">
                        {flight.travel_date}
                      </span>{" "}
                      • Time:{" "}
                      <span className="font-semibold text-slate-800">
                        {formatFlightTime(flight)}
                      </span>{" "}
                      • Base Fare:{" "}
                      <span className="font-semibold text-slate-800">
                        ₹{flight.price}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <span className="text-xs font-medium text-slate-500">
                      {availableCount} open seat{availableCount === 1 ? "" : "s"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenFlightSeats(flight.id);
                      }}
                      className="rounded-lg bg-[#9b7fcf] hover:bg-[#7f5fbb] px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      {isFocused ? "Back to List" : "Select Seats"}
                    </button>
                  </div>
                </div>

                {isFocused && (
                  <div className="border-t border-slate-100 bg-slate-50/50 p-5">
                    {Array.isArray(flight.seats) && flight.seats.length > 0 ? (
                      <div className="grid gap-6 md:grid-cols-[1fr_17rem] md:items-start">
                        <div className="max-h-[32rem] overflow-y-auto rounded-xl bg-slate-50 p-4 border border-slate-200/70">
                          <SeatMap
                            flight={flight}
                            selectedSeatIds={selectedSeatIds}
                            busySeats={busySeats}
                            onSelect={(seat) => handleSelectSeat(flight.id, seat)}
                          />
                        </div>

                        <div className="space-y-4 md:sticky md:top-4">
                          <Legend />

                          <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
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
                                    className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                                  >
                                    Clear
                                  </button>
                                </div>

                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {selectedSeats.map((s) => (
                                    <span
                                      key={s.id}
                                      className="inline-flex items-center gap-1 rounded-md bg-[#fff1f4] border border-[#f0506e]/30 px-2 py-0.5 text-xs font-bold text-[#d93856]"
                                    >
                                      {s.seat_number}
                                      <button
                                        type="button"
                                        disabled={isBookingThisFlight}
                                        onClick={() =>
                                          handleSelectSeat(flight.id, s)
                                        }
                                        aria-label={`Remove seat ${s.seat_number}`}
                                        className="text-[#d93856] hover:text-rose-800 cursor-pointer"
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

                                <p className="mt-2 text-base font-bold text-slate-900">
                                  Total: ₹{totalFare}
                                </p>

                                <button
                                  type="button"
                                  disabled={isBookingThisFlight}
                                  onClick={() =>
                                    handleBookSeats(flight.id, selectedSeats)
                                  }
                                  className="mt-4 w-full rounded-lg bg-[#f0506e] px-4 py-2 text-sm font-semibold text-white hover:bg-[#dc3d5c] disabled:opacity-50 transition cursor-pointer"
                                >
                                  {isBookingThisFlight
                                    ? "Booking..."
                                    : isAuthenticated
                                      ? `Confirm & Proceed to Payment (${selectedSeats.length})`
                                      : `Login to Confirm (${selectedSeats.length})`}
                                </button>
                              </>
                            ) : (
                              <p className="text-slate-500">
                                Select one or more available seats to see
                                details.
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
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import axiosInstance from "../axiosinstance";

function getFare(booking) {
  return Number(booking?.price ?? booking?.amount ?? booking?.total_price ?? 0) || 0;
}

function getSeatCode(booking) {
  return booking?.seat?.seat_number || booking?.seat_number || "—";
}

function getPassengerName(booking, index) {
  return (
    booking?.passenger_name ||
    booking?.full_name ||
    booking?.user?.username ||
    booking?.user?.email ||
    `Passenger ${index + 1}`
  );
}

function isConfirmedPaid(booking) {
  const payStatus = String(booking?.payment_status || "").toUpperCase();
  const bookStatus = String(booking?.booking_status || "").toUpperCase();
  return payStatus === "PAID" || bookStatus === "CONFIRMED";
}

function getFlightInfo(booking) {
  return {
    name: booking?.flight?.flight_name || booking?.flight_name || "SkyBook Flight",
    flightNumber: booking?.flight?.flight_number || booking?.flight_number || "",
    origin: booking?.origin || booking?.flight?.origin || "Origin",
    destination: booking?.destination || booking?.flight?.destination || "Destination",
    date: booking?.flight?.travel_date || booking?.travel_date || "—",
    departureTime: booking?.flight?.departure_time || booking?.departure_time || "—",
    arrivalTime: booking?.flight?.arrival_time || booking?.arrival_time || "—",
  };
}

function buildTicketGroups(items) {
  const sorted = [...items].sort((a, b) => Number(b.id) - Number(a.id));
  const groups = [];

  for (const b of sorted) {
    const flight = getFlightInfo(b);
    const flightKey =
      b.flight?.id ??
      b.flight_id ??
      `${flight.name}-${flight.origin}-${flight.destination}-${flight.date}`;

    const tsRaw = b.booking_time || b.created_at || b.updated_at;
    const ts = tsRaw ? new Date(tsRaw).getTime() : null;
    const paymentRef =
      b.razorpay_payment_id || b.payment_id || b.payment?.razorpay_payment_id || "";

    const existing = groups.find((g) => {
      if (g.flightKey !== flightKey) return false;
      if (paymentRef && g.paymentRef && paymentRef === g.paymentRef) return true;
      if (ts && g.anchorTs) return Math.abs(g.anchorTs - ts) <= 15000;
      return Math.abs(g.lastId - Number(b.id)) <= 5;
    });

    if (existing) {
      existing.items.push(b);
      existing.lastId = Number(b.id);
    } else {
      groups.push({
        key: `ticket-${b.id}`,
        flightKey,
        anchorTs: ts,
        lastId: Number(b.id),
        paymentRef,
        items: [b],
      });
    }
  }

  return groups.map((g) => {
    const orderedItems = [...g.items].reverse();
    const first = orderedItems[0];
    const totalAmount = orderedItems.reduce((sum, item) => sum + getFare(item), 0);
    const paymentId =
      g.paymentRef ||
      first?.razorpay_payment_id ||
      first?.payment_id ||
      first?.payment?.razorpay_payment_id ||
      "";

    return {
      key: g.key,
      flight: getFlightInfo(first),
      items: orderedItems,
      totalAmount,
      paymentId,
    };
  });
}

export default function ViewTicket() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const stateBatch = location.state?.batch;

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const targetIds = useMemo(() => {
    const idsParam = searchParams.get("ids") || "";
    const parsed = idsParam
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (parsed.length > 0) return parsed;
    if (Array.isArray(stateBatch?.items) && stateBatch.items.length > 0) {
      return stateBatch.items.map((item) => Number(item.id)).filter(Boolean);
    }
    return [];
  }, [searchParams, stateBatch]);

  useEffect(() => {
    let active = true;
    const loadBookings = async () => {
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
            err?.response?.data?.error ||
              err?.response?.data?.detail ||
              "Could not load booked tickets."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadBookings();
    return () => {
      active = false;
    };
  }, []);

  const tickets = useMemo(() => {
    const paidBookings = bookings.filter(isConfirmedPaid);
    if (targetIds.length > 0) {
      const filtered = paidBookings.filter((b) => targetIds.includes(Number(b.id)));
      return buildTicketGroups(filtered.length > 0 ? filtered : paidBookings);
    }
    return buildTicketGroups(paidBookings);
  }, [bookings, targetIds]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2">
          <Link
            to="/bookings"
            className="rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            ← My bookings
          </Link>
          {targetIds.length > 0 && (
            <Link
              to="/view-ticket"
              className="rounded-full border border-amber-300 bg-amber-100 px-3.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-200"
            >
              Show all tickets
            </Link>
          )}
        </div>

        {tickets.length > 0 && (
          <button
            type="button"
            onClick={() => window.print()}
            className="cursor-pointer rounded-full bg-gradient-to-r from-red-600 to-red-700 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-red-700/25 transition hover:from-red-700 hover:to-red-800"
          >
            Print tickets
          </button>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Loading booked tickets...
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : tickets.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <p className="text-sm text-slate-600">No confirmed booked tickets found yet.</p>
          <Link
            to="/bookings"
            className="inline-block rounded-full bg-gradient-to-r from-red-600 to-red-700 px-5 py-2 text-xs font-semibold text-white shadow-md shadow-red-700/25 transition hover:from-red-700 hover:to-red-800"
          >
            Go to my bookings
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {tickets.map((ticket) => (
            <div
              key={ticket.key}
              className="break-inside-avoid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-3 bg-sky-900 px-4 py-3 text-white">
                <div className="min-w-0">
                  <span className="inline-block rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold tracking-wide text-emerald-200">
                    CONFIRMED E-TICKET
                  </span>
                  <h2 className="mt-0.5 truncate text-sm font-bold">
                    {ticket.flight.name}{" "}
                    {ticket.flight.flightNumber ? `(${ticket.flight.flightNumber})` : ""}
                  </h2>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[10px] text-sky-200">Travel date</p>
                  <p className="text-xs font-bold">{ticket.flight.date}</p>
                </div>
              </div>

              <div className="space-y-3 p-4">
                {/* Route */}
                <div className="flex items-center justify-between border-b border-dashed border-slate-200 pb-3">
                  <div>
                    <p className="text-xl font-extrabold leading-tight text-slate-900">
                      {ticket.flight.origin}
                    </p>
                    {ticket.flight.departureTime && ticket.flight.departureTime !== "—" && (
                      <p className="text-xs text-slate-500">{ticket.flight.departureTime}</p>
                    )}
                  </div>

                  <div className="flex flex-1 items-center gap-1.5 px-4 text-sky-600">
                    <span className="h-px flex-1 bg-slate-300" />
                    <span className="text-xs font-semibold">✈</span>
                    <span className="h-px flex-1 bg-slate-300" />
                  </div>

                  <div className="text-right">
                    <p className="text-xl font-extrabold leading-tight text-slate-900">
                      {ticket.flight.destination}
                    </p>
                    {ticket.flight.arrivalTime && ticket.flight.arrivalTime !== "—" && (
                      <p className="text-xs text-slate-500">{ticket.flight.arrivalTime}</p>
                    )}
                  </div>
                </div>

                {/* Passengers */}
                <div>
                  <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Passengers &amp; seats ({ticket.items.length})
                  </h3>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {ticket.items.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-slate-900">
                            {getPassengerName(item, idx)}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            PNR: {item.pnr || `#${item.id}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="rounded bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-700">
                            Seat {getSeatCode(item)}
                          </span>
                          <span className="font-semibold text-slate-700">₹{getFare(item)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Footer */}
                <div className="flex flex-col gap-1 border-t border-slate-200 pt-3 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    {ticket.paymentId ? (
                      <span>
                        Payment ref:{" "}
                        <strong className="font-mono text-slate-700">{ticket.paymentId}</strong>
                      </span>
                    ) : (
                      <span>Payment status: PAID</span>
                    )}
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    Total paid: ₹{ticket.totalAmount}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
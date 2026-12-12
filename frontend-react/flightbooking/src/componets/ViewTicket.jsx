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
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2.5">
          <Link
            to="/bookings"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            ← Back to My Bookings
          </Link>
          {targetIds.length > 0 && (
            <Link
              to="/view-ticket"
              className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 transition"
            >
              Show All Booked Tickets
            </Link>
          )}
        </div>

        {tickets.length > 0 && (
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 transition cursor-pointer"
          >
            Print Tickets
          </button>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading booked tickets...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
          {error}
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <p className="text-sm text-slate-600">No confirmed booked tickets found yet.</p>
          <Link
            to="/bookings"
            className="inline-block rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 transition"
          >
            Go to My Bookings
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {tickets.map((ticket) => (
            <div
              key={ticket.key}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md break-inside-avoid"
            >
              <div className="bg-sky-700 px-6 py-5 text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <span className="inline-block rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-emerald-200">
                    CONFIRMED E-TICKET
                  </span>
                  <h2 className="mt-1 text-xl font-bold">
                    {ticket.flight.name}{" "}
                    {ticket.flight.flightNumber ? `(${ticket.flight.flightNumber})` : ""}
                  </h2>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs text-sky-100">Travel Date</p>
                  <p className="text-sm font-bold">{ticket.flight.date}</p>
                </div>
              </div>

              <div className="p-6 space-y-6">
                <div className="flex items-center justify-between border-b border-dashed border-slate-200 pb-5">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-slate-400">From</p>
                    <p className="text-2xl font-extrabold text-slate-900">
                      {ticket.flight.origin}
                    </p>
                    {ticket.flight.departureTime && ticket.flight.departureTime !== "—" && (
                      <p className="text-xs text-slate-500">{ticket.flight.departureTime}</p>
                    )}
                  </div>

                  <div className="px-3 text-center text-xs font-semibold text-sky-600">
                    ✈ Direct Flight
                  </div>

                  <div className="text-right">
                    <p className="text-xs uppercase tracking-wider text-slate-400">To</p>
                    <p className="text-2xl font-extrabold text-slate-900">
                      {ticket.flight.destination}
                    </p>
                    {ticket.flight.arrivalTime && ticket.flight.arrivalTime !== "—" && (
                      <p className="text-xs text-slate-500">{ticket.flight.arrivalTime}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Passengers & Seats ({ticket.items.length})
                  </h3>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {ticket.items.map((item, idx) => (
                      <div
                        key={item.id}
                        className="px-4 py-3 flex items-center justify-between gap-4 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">
                            {getPassengerName(item, idx)}
                          </p>
                          <p className="font-mono text-xs text-slate-500">
                            PNR: {item.pnr || `#${item.id}`}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="inline-block rounded bg-sky-50 px-2.5 py-1 font-mono text-xs font-bold text-sky-700">
                            Seat {getSeatCode(item)}
                          </span>
                          <p className="mt-1 text-xs font-semibold text-slate-700">
                            ₹{getFare(item)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500">
                  <div>
                    {ticket.paymentId ? (
                      <span>
                        Payment Ref:{" "}
                        <strong className="font-mono text-slate-700">
                          {ticket.paymentId}
                        </strong>
                      </span>
                    ) : (
                      <span>Payment Status: PAID</span>
                    )}
                  </div>
                  <div className="text-base font-bold text-slate-900">
                    Total Paid: ₹{ticket.totalAmount}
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

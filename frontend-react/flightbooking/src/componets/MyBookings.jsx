import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axiosInstance from "../axiosinstance";

function ensureRazorpayLoaded() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), {
        once: true,
      });
      existing.addEventListener("error", () => resolve(false), { once: true });
      setTimeout(() => resolve(Boolean(window.Razorpay)), 500);
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function extractApiError(err, fallback) {
  const statusCode = err?.response?.status;
  const data = err?.response?.data;
  if (!data) return statusCode ? `${fallback} (HTTP ${statusCode})` : fallback;

  if (typeof data === "string") {
    if (/<!doctype html|<html/i.test(data)) {
      return `Server error (HTTP ${statusCode || 500}). Check server logs for details.`;
    }
    return data.length > 240 ? `${data.slice(0, 240)}...` : data;
  }

  if (data.detail) return String(data.detail);
  if (data.error) return String(data.error);
  if (data.message) return String(data.message);

  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    return `${firstKey}: ${Array.isArray(val) ? val[0] : val}`;
  }
  return fallback;
}

function isBookingCancelledStatus(statusVal) {
  const s = String(statusVal || "").toUpperCase();
  return s === "CANCELLED" || s === "CANCELLED_BY_AIRLINE";
}

function isBookingPaidStatus(booking) {
  const pay = String(booking?.payment_status || "").toUpperCase();
  const st = String(booking?.booking_status || "").toUpperCase();
  return pay === "PAID" || pay === "REFUNDED" || st === "CONFIRMED";
}

function getFare(booking) {
  return Number(booking?.price ?? booking?.amount ?? booking?.total_price ?? 0) || 0;
}

function getSeatCode(booking) {
  return booking?.seat?.seat_number || booking?.seat_number || "—";
}

function getFlightInfo(booking) {
  return {
    name: booking?.flight?.flight_name || booking?.flight_name || "Flight",
    flightNumber: booking?.flight?.flight_number || booking?.flight_number || "",
    origin: booking?.origin || booking?.flight?.origin || "",
    destination: booking?.destination || booking?.flight?.destination || "",
    date: booking?.flight?.travel_date || booking?.travel_date || "—",
    departureTime: booking?.flight?.departure_time || booking?.departure_time || "",
    arrivalTime: booking?.flight?.arrival_time || booking?.arrival_time || "",
    status: String(booking?.flight?.status || "").toUpperCase(),
  };
}

function formatFareSummary(items, totalAmount) {
  if (items.length <= 1) return `₹${totalAmount}`;
  const fares = items.map(getFare);
  const allEqual = fares.length > 0 && fares.every((f) => f === fares[0] && f > 0);
  if (allEqual) {
    return `${items.length} × ₹${fares[0]} = ₹${totalAmount}`;
  }
  return `${fares.map((f) => `₹${f}`).join(" + ")} = ₹${totalAmount}`;
}

function buildBookingBatches(bookings) {
  const sorted = [...bookings].sort((a, b) => Number(b.id) - Number(a.id));
  const batches = [];

  for (const b of sorted) {
    const flightKey =
      b.flight?.id ??
      b.flight_id ??
      `${getFlightInfo(b).name}-${getFlightInfo(b).origin}-${getFlightInfo(b).destination}`;

    const tsRaw = b.booking_time || b.created_at;
    const ts = tsRaw ? new Date(tsRaw).getTime() : null;
    const isPaid = isBookingPaidStatus(b);
    const isCancelled = isBookingCancelledStatus(b.booking_status);

    const existingBatch = batches.find((batch) => {
      if (batch.flightKey !== flightKey) return false;
      if (batch.isCancelled !== isCancelled) return false;
      if (batch.isPaid !== isPaid) return false;
      if (batch.items.length >= 6) return false;
      if (ts && batch.anchorTs) {
        return Math.abs(batch.anchorTs - ts) <= 15000;
      }
      return Math.abs(batch.lastId - Number(b.id)) <= 5;
    });

    if (existingBatch) {
      existingBatch.items.push(b);
      existingBatch.lastId = Number(b.id);
    } else {
      batches.push({
        key: `batch-${b.id}`,
        flightKey,
        anchorTs: ts,
        lastId: Number(b.id),
        isPaid,
        isCancelled,
        items: [b],
      });
    }
  }

  return batches.map((batch) => {
    const items = [...batch.items].reverse();
    const first = items[0];
    const flight = getFlightInfo(first);
    const seats = items.map(getSeatCode);
    const pnrs = items.map((item) => item.pnr).filter(Boolean);
    const totalAmount = items.reduce((sum, item) => sum + getFare(item), 0);

    const allCancelled = items.every((item) =>
      isBookingCancelledStatus(item.booking_status)
    );
    const cancelledByAirline = items.some(
      (item) => String(item.booking_status || "").toUpperCase() === "CANCELLED_BY_AIRLINE"
    );
    const allPaid =
      !allCancelled && items.every((item) => isBookingPaidStatus(item));

    const isDeparted = flight.status === "DEPARTED";
    const isFlightCancelled = flight.status === "CANCELLED";

    const canPay = !allPaid && !allCancelled && !isDeparted && !isFlightCancelled && totalAmount > 0;
    const canCancel = items.some(
      (item) =>
        !isBookingCancelledStatus(item.booking_status) &&
        !isDeparted &&
        !isFlightCancelled
    );

    const refunds = items
      .map((item) => item.latest_refund)
      .filter(Boolean);
    const totalRefundAmount = refunds.reduce(
      (sum, r) => sum + (Number(r.refund_amount) || 0),
      0
    );

    return {
      ...batch,
      first,
      flight,
      items,
      seats,
      pnrs,
      totalAmount,
      allPaid,
      allCancelled,
      cancelledByAirline,
      isDeparted,
      canPay,
      canCancel,
      refunds,
      totalRefundAmount,
    };
  });
}

/* ---------- UI helpers ---------- */

function PlaneIcon({ className = "h-5 w-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
    </svg>
  );
}

// Tone per booking state: accent bar + badge colours
const TONES = {
  paid: { bar: "border-l-emerald-500", badge: "bg-emerald-100 text-emerald-700", label: "Confirmed" },
  cancelled: { bar: "border-l-red-500", badge: "bg-red-100 text-red-700", label: "Cancelled" },
  airline: { bar: "border-l-red-500", badge: "bg-red-100 text-red-700", label: "Cancelled by airline" },
  departed: { bar: "border-l-slate-400", badge: "bg-slate-200 text-slate-700", label: "Departed" },
  pending: { bar: "border-l-amber-500", badge: "bg-amber-100 text-amber-800", label: "Payment pending" },
};

function getTone(batch) {
  if (batch.allPaid) return TONES.paid;
  if (batch.cancelledByAirline) return TONES.airline;
  if (batch.allCancelled) return TONES.cancelled;
  if (batch.isDeparted) return TONES.departed;
  return TONES.pending;
}

function Detail({ label, children, mono = false }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`text-xs font-semibold text-slate-900 ${mono ? "font-mono" : ""}`}>
        {children}
      </p>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5">
      <div className="h-4 w-1/3 rounded bg-slate-200" />
      <div className="mt-5 h-8 w-2/3 rounded bg-slate-200" />
      <div className="mt-5 grid grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-8 rounded bg-slate-100" />
        ))}
      </div>
    </div>
  );
}

export default function MyBookings() {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payingKey, setPayingKey] = useState(null);
  const [cancellingKey, setCancellingKey] = useState(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  const loadBookings = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await axiosInstance.get("/bookings/");
      setBookings(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setError(extractApiError(err, "Could not load bookings."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBookings();
  }, []);

  const batches = useMemo(() => buildBookingBatches(bookings), [bookings]);

  const handlePayBatch = async (batch) => {
    setPayingKey(batch.key);
    setError("");
    setStatusMsg("");

    const loaded = await ensureRazorpayLoaded();
    if (!loaded || !window.Razorpay) {
      setError("Razorpay Checkout script failed to load.");
      setPayingKey(null);
      return;
    }

    const bookingIds = batch.items.map((item) => item.id);
    const seatSummary = batch.seats.join(", ");

    try {
      const orderRes = await axiosInstance.post("/payments/create-order/", {
        booking_id: bookingIds[0],
        booking_ids: bookingIds,
        amount: batch.totalAmount,
      });

      const {
        order_id,
        razorpay_order_id,
        amount,
        currency,
        key,
        key_id,
        razorpay_key,
      } = orderRes.data;

      const options = {
        key:
          key ||
          key_id ||
          razorpay_key ||
          import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: amount ?? Math.round(batch.totalAmount * 100),
        currency: currency || "INR",
        name: "SkyBook Flights",
        description: `${batch.items.length} Seat(s): ${seatSummary}`,
        order_id: order_id || razorpay_order_id,
        handler: async (response) => {
          try {
            await axiosInstance.post("/payments/verify/", {
              booking_id: bookingIds[0],
              booking_ids: bookingIds,
              amount: batch.totalAmount,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            setStatusMsg(
              `Paid ₹${batch.totalAmount} for seat(s) ${seatSummary}. Booking confirmed!`
            );
            await loadBookings();
          } catch (verifyErr) {
            setError(
              extractApiError(verifyErr, "Payment verification failed on server.")
            );
            await loadBookings();
          } finally {
            setPayingKey(null);
          }
        },
        modal: {
          ondismiss: () => setPayingKey(null),
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp) => {
        setError(resp.error?.description || "Payment failed. Please try again.");
        setPayingKey(null);
      });
      rzp.open();
    } catch (err) {
      setError(extractApiError(err, "Could not start Razorpay payment."));
      setPayingKey(null);
    }
  };

  const handleCancelBatch = async (batch) => {
    setCancellingKey(batch.key);
    setError("");
    setStatusMsg("");

    try {
      const cancellableItems = batch.items.filter(
        (item) => !isBookingCancelledStatus(item.booking_status)
      );

      let totalRefund = 0;
      let lastPct = null;

      for (const item of cancellableItems) {
        const res = await axiosInstance.post(`/bookings/${item.id}/cancel/`);
        if (res.data?.refund_amount != null) {
          totalRefund += Number(res.data.refund_amount) || 0;
        }
        if (res.data?.refund_percentage != null) {
          lastPct = res.data.refund_percentage;
        }
      }

      const refundNote =
        totalRefund > 0
          ? ` Refund issued: ₹${totalRefund.toFixed(2)}${lastPct ? ` (${lastPct}%)` : ""}.`
          : "";
      setStatusMsg(`Cancelled seat(s) ${batch.seats.join(", ")}.${refundNote}`);
      await loadBookings();
    } catch (err) {
      setError(extractApiError(err, "Could not cancel booking."));
      await loadBookings();
    } finally {
      setCancellingKey(null);
    }
  };

  const openViewTicket = (batch) => {
    const ids = batch.items.map((item) => item.id).join(",");
    navigate(`/view-ticket?ids=${encodeURIComponent(ids)}`, {
      state: { batch },
    });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">My bookings</h1>
          <p className="mt-1 text-sm text-slate-500">
            Pay for your seats, cancel a booking, or open your ticket.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/view-ticket"
            className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-slate-400 hover:bg-slate-50"
          >
            Booked tickets
          </Link>
          <Link
            to="/flights"
            className="rounded-full bg-gradient-to-r from-red-600 to-red-700 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-red-700/25 transition hover:from-red-700 hover:to-red-800"
          >
            Search flights
          </Link>
        </div>
      </div>

      {/* Messages */}
      {statusMsg && (
        <div role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}
      {error && (
        <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="mt-6 space-y-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : batches.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <PlaneIcon className="h-7 w-7 rotate-45" />
          </span>
          <h2 className="mt-4 text-lg font-bold text-slate-900">No bookings yet</h2>
          <p className="mt-1 text-sm text-slate-500">Search for a flight and reserve your first seat.</p>
          <Link
            to="/flights"
            className="mt-5 inline-flex rounded-full bg-gradient-to-r from-red-600 to-red-700 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-red-700/25 transition hover:from-red-700 hover:to-red-800"
          >
            Search flights
          </Link>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {batches.map((batch) => {
            const { flight } = batch;
            const fareLabel = formatFareSummary(batch.items, batch.totalAmount);
            const isBusy = payingKey === batch.key || cancellingKey === batch.key;
            const tone = getTone(batch);
            const showActions = batch.canPay || batch.allPaid || batch.canCancel;

            return (
              <article
                key={batch.key}
                className={`overflow-hidden rounded-2xl border border-slate-200 border-l-4 bg-white shadow-sm ${tone.bar}`}
              >
                {/* Top row: airline + status */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                      <PlaneIcon className="h-3.5 w-3.5 rotate-45" />
                    </span>
                    <p className="text-[13px] font-bold text-slate-900">
                      {flight.name}
                      {flight.flightNumber && (
                        <span className="ml-2 font-mono text-xs font-medium text-slate-500">
                          {flight.flightNumber}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {batch.items.length} {batch.items.length === 1 ? "passenger" : "passengers"}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone.badge}`}>
                      {tone.label}
                    </span>
                  </div>
                </div>

                {/* Route */}
                <div className="px-4 pt-3">
                  <div className="flex items-center gap-4">
                    <div className="min-w-0">
                      <p className="text-lg font-extrabold leading-tight tracking-tight text-slate-900">
                        {flight.departureTime || "—"}
                      </p>
                      <p className="truncate text-xs font-medium text-slate-500">{flight.origin}</p>
                    </div>

                    <div className="flex flex-1 items-center gap-2 text-slate-300">
                      <span className="h-px flex-1 bg-slate-300" />
                      <PlaneIcon className="h-4 w-4 rotate-90 text-sky-600" />
                      <span className="h-px flex-1 bg-slate-300" />
                    </div>

                    <div className="min-w-0 text-right">
                      <p className="text-lg font-extrabold leading-tight tracking-tight text-slate-900">
                        {flight.arrivalTime || "—"}
                      </p>
                      <p className="truncate text-xs font-medium text-slate-500">{flight.destination}</p>
                    </div>
                  </div>
                </div>

                {/* Details */}
                <div className="mt-3 grid grid-cols-2 gap-3 px-4 sm:grid-cols-4">
                  <Detail label="Travel date">{flight.date}</Detail>
                  <Detail label="Seats" mono>{batch.seats.join(", ")}</Detail>
                  <Detail label="PNR" mono>{batch.pnrs.join(", ") || "Pending"}</Detail>
                  <Detail label="Fare">{fareLabel}</Detail>
                </div>

                {/* Refund */}
                {batch.refunds.length > 0 && (
                  <div className="mx-4 mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
                    <strong>Refund {batch.refunds[0].status}:</strong> ₹
                    {batch.totalRefundAmount.toFixed(2)} ({batch.refunds[0].refund_percentage}%) —{" "}
                    {batch.refunds[0].expected_refund_time}
                  </div>
                )}

                {/* Passengers */}
                <div className="mx-4 mt-3 grid gap-1.5 border-t border-dashed border-slate-200 pt-3 sm:grid-cols-2 lg:grid-cols-3">
                  {batch.items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-800">
                          Passenger {idx + 1} · Seat{" "}
                          <span className="font-mono text-sky-700">{getSeatCode(item)}</span>
                        </p>
                        <p className="truncate font-mono text-[11px] text-slate-500">
                          {item.pnr || `#${item.id}`} · {item.booking_status}
                        </p>
                      </div>
                      <span className="font-bold text-slate-900">₹{getFare(item)}</span>
                    </div>
                  ))}
                </div>

                {/* Actions */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
                  <p className="text-xs text-slate-500">
                    Total <span className="text-base font-extrabold text-slate-900">₹{batch.totalAmount}</span>
                  </p>

                  {showActions && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {batch.canCancel && (
                        <button
                          type="button"
                          onClick={() => handleCancelBatch(batch)}
                          disabled={isBusy}
                          className="cursor-pointer rounded-full border border-red-200 bg-white px-4 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {cancellingKey === batch.key ? "Cancelling..." : "Cancel"}
                        </button>
                      )}

                      {batch.allPaid && (
                        <button
                          type="button"
                          onClick={() => openViewTicket(batch)}
                          className="cursor-pointer rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                        >
                          View ticket
                        </button>
                      )}

                      {batch.canPay && (
                        <button
                          type="button"
                          onClick={() => handlePayBatch(batch)}
                          disabled={isBusy}
                          className="cursor-pointer rounded-full bg-gradient-to-r from-red-600 to-red-700 px-5 py-1.5 text-xs font-semibold text-white shadow-md shadow-red-700/25 transition hover:from-red-700 hover:to-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {payingKey === batch.key ? "Opening..." : `Pay ₹${batch.totalAmount}`}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
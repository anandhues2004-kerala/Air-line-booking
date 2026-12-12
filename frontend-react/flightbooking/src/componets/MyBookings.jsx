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
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
          <p className="mt-1 text-sm text-slate-500">
            View booking details, pay combined seat totals via Razorpay, manage cancellations, or open your ticket.
          </p>
        </div>
        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <Link
            to="/view-ticket"
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 transition"
          >
            Booked Tickets
          </Link>
          <Link
            to="/flights"
            className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 transition"
          >
            + Search Flights
          </Link>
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

      {loading ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading bookings...
        </div>
      ) : batches.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No bookings yet. Go to{" "}
          <Link to="/flights" className="font-semibold text-sky-600 hover:underline">
            Search Flights
          </Link>{" "}
          to reserve seats.
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {batches.map((batch) => {
            const { flight } = batch;
            const fareLabel = formatFareSummary(batch.items, batch.totalAmount);
            const isBusy = payingKey === batch.key || cancellingKey === batch.key;

            const statusBadgeText = batch.allPaid
              ? "CONFIRMED / PAID"
              : batch.cancelledByAirline
              ? "CANCELLED BY AIRLINE"
              : batch.allCancelled
              ? "CANCELLED"
              : batch.isDeparted
              ? "DEPARTED"
              : "PENDING";

            return (
              <div
                key={batch.key}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-base font-bold text-slate-900">
                        {flight.name}{" "}
                        {flight.flightNumber ? `(${flight.flightNumber})` : ""} —{" "}
                        {flight.origin} → {flight.destination}
                      </h2>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {batch.items.length}{" "}
                        {batch.items.length === 1 ? "Passenger" : "Passengers"}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          batch.allPaid
                            ? "bg-emerald-100 text-emerald-700"
                            : batch.allCancelled
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {statusBadgeText}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Date: <strong className="text-slate-800">{flight.date}</strong>
                      </span>
                      {(flight.departureTime || flight.arrivalTime) && (
                        <span>
                          Timing:{" "}
                          <strong className="text-slate-800">
                            {flight.departureTime || "—"} → {flight.arrivalTime || "—"}
                          </strong>
                        </span>
                      )}
                      <span>
                        Seats:{" "}
                        <strong className="font-mono text-sky-700">
                          {batch.seats.join(", ")}
                        </strong>
                      </span>
                      <span>
                        PNR:{" "}
                        <strong className="font-mono text-slate-800">
                          {batch.pnrs.join(", ") || "Pending"}
                        </strong>
                      </span>
                      <span>
                        Fare: <strong className="text-slate-900">{fareLabel}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                    {batch.canPay && (
                      <button
                        type="button"
                        onClick={() => handlePayBatch(batch)}
                        disabled={isBusy}
                        className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition cursor-pointer"
                      >
                        {payingKey === batch.key
                          ? "Opening..."
                          : `Pay ₹${batch.totalAmount}`}
                      </button>
                    )}

                    {batch.allPaid && (
                      <button
                        type="button"
                        onClick={() => openViewTicket(batch)}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition cursor-pointer"
                      >
                        View Ticket
                      </button>
                    )}

                    {batch.canCancel && (
                      <button
                        type="button"
                        onClick={() => handleCancelBatch(batch)}
                        disabled={isBusy}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition cursor-pointer"
                      >
                        {cancellingKey === batch.key ? "Cancelling..." : "Cancel"}
                      </button>
                    )}
                  </div>
                </div>

                {batch.refunds.length > 0 && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-900">
                    <strong>Refund {batch.refunds[0].status}:</strong> ₹
                    {batch.totalRefundAmount.toFixed(2)} ({batch.refunds[0].refund_percentage}%) —{" "}
                    {batch.refunds[0].expected_refund_time}
                  </div>
                )}

                {/* Per-seat booking breakdown */}
                <div className="border-t border-slate-100 pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  {batch.items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-lg bg-slate-50 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-slate-800">
                          Passenger {idx + 1} • Seat{" "}
                          <span className="font-mono text-sky-700">
                            {getSeatCode(item)}
                          </span>
                        </span>
                        <div className="font-mono text-[11px] text-slate-500">
                          PNR: {item.pnr || `#${item.id}`} • {item.booking_status}
                        </div>
                      </div>
                      <span className="font-semibold text-slate-900">
                        ₹{getFare(item)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

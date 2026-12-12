import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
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
  const data = err?.response?.data;
  if (!data) return fallback;
  if (typeof data === "string") return data;
  if (data.detail) return data.detail;
  if (data.error) return data.error;
  if (data.message) return data.message;

  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    return `${firstKey}: ${Array.isArray(val) ? val[0] : val}`;
  }
  return fallback;
}

export default function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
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

  const handlePayNow = async (booking) => {
    setPayingId(booking.id);
    setError("");
    setStatusMsg("");

    const loaded = await ensureRazorpayLoaded();
    if (!loaded || !window.Razorpay) {
      setError(
        "Razorpay Checkout script failed to load. Check your internet connection or ad-blocker."
      );
      setPayingId(null);
      return;
    }

    try {
      const orderRes = await axiosInstance.post("/payments/create-order/", {
        booking_id: booking.id,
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
        amount,
        currency: currency || "INR",
        name: "SkyBook Flights",
        description: `Booking PNR ${booking.pnr}`,
        order_id: order_id || razorpay_order_id,
        handler: async (response) => {
          try {
            await axiosInstance.post("/payments/verify/", {
              booking_id: booking.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            setStatusMsg(`Payment verified! PNR ${booking.pnr} is confirmed.`);
            await loadBookings();
          } catch (verifyErr) {
            setError(
              extractApiError(
                verifyErr,
                "Payment verification failed on the server."
              )
            );
            await loadBookings();
          } finally {
            setPayingId(null);
          }
        },
        modal: {
          ondismiss: () => setPayingId(null),
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp) => {
        setError(resp.error?.description || "Payment failed. Please try again.");
        setPayingId(null);
      });
      rzp.open();
    } catch (err) {
      setError(extractApiError(err, "Could not initiate Razorpay payment."));
      setPayingId(null);
    }
  };

  const handleCancelBooking = async (bookingId) => {
    setCancellingId(bookingId);
    setError("");
    setStatusMsg("");

    try {
      await axiosInstance.post(`/bookings/${bookingId}/cancel/`);
      setStatusMsg("Booking cancelled.");
      await loadBookings();
    } catch (err) {
      setError(extractApiError(err, "Could not cancel booking."));
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
          <p className="mt-1 text-sm text-slate-500">
            View your PNRs, pay pending reservations via Razorpay, or cancel.
          </p>
        </div>
        <Link
          to="/flights"
          className="self-start sm:self-auto rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 transition"
        >
          + Search Flights
        </Link>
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
      ) : bookings.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No bookings yet. Go to{" "}
          <Link to="/flights" className="font-semibold text-sky-600 hover:underline">
            Search Flights
          </Link>{" "}
          to reserve a seat.
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {bookings.map((b) => {
            const canPay =
              b.payment_status !== "PAID" && b.booking_status !== "CANCELLED";
            const canCancel = b.booking_status !== "CANCELLED";

            return (
              <div
                key={b.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="rounded bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-900">
                      PNR: {b.pnr}
                    </span>
                    <h2 className="text-base font-semibold text-slate-900">
                      {b.flight?.flight_name || "Flight"} ({b.origin} →{" "}
                      {b.destination})
                    </h2>
                  </div>

                  <p className="mt-2 text-xs text-slate-600">
                    Date:{" "}
                    <span className="font-semibold text-slate-800">
                      {b.flight?.travel_date || b.travel_date || "—"}
                    </span>{" "}
                    • Seat:{" "}
                    <span className="font-semibold text-slate-800">
                      {b.seat?.seat_number || "—"}
                    </span>{" "}
                    • Fare:{" "}
                    <span className="font-semibold text-slate-800">
                      ₹{b.price}
                    </span>
                  </p>

                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {b.booking_status}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        b.payment_status === "PAID"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {b.payment_status}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {canPay && (
                    <button
                      type="button"
                      onClick={() => handlePayNow(b)}
                      disabled={payingId === b.id}
                      className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition"
                    >
                      {payingId === b.id ? "Opening..." : `Pay ₹${b.price}`}
                    </button>
                  )}
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => handleCancelBooking(b.id)}
                      disabled={cancellingId === b.id}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 transition"
                    >
                      {cancellingId === b.id ? "Cancelling..." : "Cancel"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

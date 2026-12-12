import { Navigate, Route, Routes } from "react-router-dom";
import Header from "../Hederfooter/Header";
import Footer from "../Hederfooter/Footer";
import { useAuth } from "./Authprovider";
import PrivateRoutes from "./PrivateRoutes";
import Publicroutes from "./Publicroutes";
import Login from "./Login";
import Register from "./Register";
import ForgotPassword from "./ForgotPassword";
import ResetPassword from "./ResetPassword";
import UserDashboard from "./UserDashboard";
import AdminDashboard from "./AdminDashboard";
import FlightSearch from "./FlightSearch";
import MyBookings from "./MyBookings";
import ViewTicket from "./ViewTicket";

function HomeRedirect() {
  const { isAuthenticated, isStaff } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/flights" replace />;
  }
  return <Navigate to={isStaff ? "/admin/dashboard" : "/dashboard"} replace />;
}

export default function Approuter() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header />

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomeRedirect />} />

          {/* Public for both guests and logged-in users */}
          <Route path="/flights" element={<FlightSearch />} />

          {/* Guest-only routes */}
          <Route
            path="/login"
            element={
              <Publicroutes>
                <Login />
              </Publicroutes>
            }
          />
          <Route
            path="/register"
            element={
              <Publicroutes>
                <Register />
              </Publicroutes>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <Publicroutes>
                <ForgotPassword />
              </Publicroutes>
            }
          />
          <Route
            path="/reset-password"
            element={
              <Publicroutes>
                <ResetPassword />
              </Publicroutes>
            }
          />

          {/* Protected routes (login required) */}
          <Route
            path="/dashboard"
            element={
              <PrivateRoutes>
                <UserDashboard />
              </PrivateRoutes>
            }
          />
          <Route
            path="/bookings"
            element={
              <PrivateRoutes>
                <MyBookings />
              </PrivateRoutes>
            }
          />
          <Route
            path="/view-ticket"
            element={
              <PrivateRoutes>
                <ViewTicket />
              </PrivateRoutes>
            }
          />
          <Route
            path="/admin/dashboard"
            element={
              <PrivateRoutes adminOnly>
                <AdminDashboard />
              </PrivateRoutes>
            }
          />

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </main>

      <Footer />
    </div>
  );
}

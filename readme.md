# ✈️ SkyBook — Flight Booking & Reservation System

**Lowest fares. Instant PNR.**

SkyBook is a full-stack flight reservation and airline operations platform built with **React (Vite + Tailwind CSS)** and **Django REST Framework**. It enables passengers to search upcoming flights, pick interactive cabin seats across Economy, Business, and First Class, pay securely via **Razorpay**, receive instant **PNR** e-tickets and email confirmations, and empowers administrators to manage schedules, seat inventory, bookings, and revenue.

---

## 📋 Table of Contents

* [Key Features](#-key-features)
* [Tech Stack](#-tech-stack)
* [Project Structure](#-project-structure)
* [Application Screenshots](#-application-screenshots)
* [API Endpoints Overview](#-api-endpoints-overview)
* [Getting Started](#-getting-started)
  * [Backend Setup (Django)](#1-backend-setup-django)
  * [Frontend Setup (React + Vite)](#2-frontend-setup-react--vite)
* [Environment Variables](#-environment-variables)

---

## ✨ Key Features

### 🧳 Passenger Experience

* **Authentication & Account Recovery:** User registration (with admin approval workflow), JWT-based sign-in, and secure email-based **Forgot Password / Reset Password** flow.
* **Smart Flight Search:** Filter active, non-expired flights by **Origin**, **Destination**, and **Travel Date**, with real-time seat availability counts.
* **Interactive Seat Map:** Visual cabin layout segmented by **First Class**, **Business**, and **Economy** showing *Available*, *Selected*, and *Booked* seats with live fare calculation.
* **Razorpay Payment Integration:** Seamless checkout supporting Cards, Netbanking, and Pay Later in Test/Live modes.
* **Instant PNR & E-Tickets:** Automatic PNR generation (e.g., `PNR0289C0B`), printable confirmed e-tickets, booking cancellation, and automated email confirmations.
* **Passenger Dashboard:** Track total bookings, upcoming trips, confirmed reservations, pending payments, and automatic 100% refund status when flights are cancelled by the airline.

### 🛠️ Admin Operations & Control

* **Live Analytics Cards:** Real-time metrics for Scheduled Flights, Total Seats, Total Bookings, and Daily/Monthly/Yearly paid revenue.
* **Flight Schedule Management:** Create new flights, update statuses (`SCHEDULED`, `DEPARTED`, `CANCELLED`), and automatically hide expired flights from active listings.
* **Dynamic Seat Inventory:** Add single, comma-separated, or bulk-generated seats per cabin category (`ECONOMY`, `BUSINESS`, `FIRST`) with custom pricing.

---

## 🧱 Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 18, React Router DOM, Tailwind CSS, Vite |
| **Backend** | Python, Django, Django REST Framework (DRF) |
| **Authentication** | JWT / Token Authentication + Django Password Reset Tokens |
| **Payments** | Razorpay Checkout & Order Verification |
| **Database** | MySQL / SQLite (Django ORM) |
| **Notifications** | Django SMTP Email Service (PNR & Password Reset emails) |

---

## 📁 Project Structure

```text
FlightBooking/
├── backend-dir/
│   ├── api/
│   │   ├── flight_views.py       # FlightSearchView & FlightDetailView (excludes expired/cancelled)
│   │   └── urls.py               # /api/v1/ route mappings
│   ├── accounts/                 # User registration, JWT login, forgot/reset password
│   ├── flights/
│   │   ├── models.py             # Flight, FlightSeatCategory, Seat models
│   │   ├── serializers.py        # Flight, Seat & availability serializers
│   │   └── views.py              # Admin flight & seat management endpoints
│   ├── bookings/                 # PNR generation, reservation lifecycle & cancellations
│   ├── payments/                 # Razorpay order creation, verification & refunds
│   └── manage.py
├── frontend-dir/
│   ├── src/
│   │   ├── componets/
│   │   │   ├── Login.jsx
│   │   │   ├── Register.jsx
│   │   │   ├── ForgotPassword.jsx
│   │   │   ├── ResetPassword.jsx
│   │   │   ├── FlightSearch.jsx
│   │   │   ├── AdminDashboard.jsx
│   │   │   └── ...
│   │   ├── Authprovider.jsx      # Global auth context & token persistence
│   │   └── Approuter.jsx         # Protected & public application routes
│   └── package.json
├── docs/
│   └── screenshots/              # Extracted UI screenshots from project documentation
└── README.md
```

---

## 📸 Application Screenshots

> **Note:** Export the 13 pages from `Scan document20261212_204404.pdf` into `docs/screenshots/` using the filenames listed below so all previews render directly in GitHub/Markdown viewers.

### 1. Authentication & Security Flow

| Passenger Registration | Passenger Login |
| :---: | :---: |
| ![Create Account](docs/screenshots/07-register.png)<br>*Account creation with admin approval notice (PDF Page 7)* | ![Welcome Back Login](docs/screenshots/06-login.png)<br>*Secure sign-in for passengers and admins (PDF Page 6)* |

| Forgot Password | Reset Password |
| :---: | :---: |
| ![Forgot Password](docs/screenshots/02-forgot-password.png)<br>*Request time-limited password reset link via email (PDF Page 2)* | ![Reset Password](docs/screenshots/05-reset-password.png)<br>*Set and confirm new account password (PDF Page 5)* |

---

### 2. Flight Search, Seat Selection & Checkout

| Flight Search | Interactive Cabin Seat Map |
| :---: | :---: |
| ![Search Flights](docs/screenshots/01-flight-search.png)<br>*Filter upcoming flights by origin, destination & date (PDF Page 1)* | ![Seat Selection](docs/screenshots/09-seat-selection.png)<br>*Select seats across Business & Economy with live total (PDF Page 9)* |

| Razorpay Payment Gateway |
| :---: |
| ![Razorpay Checkout](docs/screenshots/12-razorpay-payment.png)<br>*Integrated Razorpay modal supporting Cards, Netbanking & Pay Later (PDF Page 12)* |

---

### 3. Passenger Dashboard, E-Tickets & Email Confirmation

| Passenger Dashboard | My Bookings & Refunds |
| :---: | :---: |
| ![Passenger Dashboard](docs/screenshots/08-passenger-dashboard.png)<br>*Summary of total bookings, upcoming trips & pending payments (PDF Page 8)* | ![My Bookings](docs/screenshots/11-my-bookings.png)<br>*Manage confirmed tickets, pending payments & airline refunds (PDF Page 11)* |

| Confirmed Printable E-Ticket | Automated Email Confirmation |
| :---: | :---: |
| ![Confirmed E-Ticket](docs/screenshots/10-confirmed-eticket.png)<br>*Multi-passenger confirmed e-ticket with individual PNRs (PDF Page 10)* | ![Email Confirmation](docs/screenshots/03-email-confirmation.png)<br>*Instant booking confirmation email with PNR & Razorpay Payment ID (PDF Pages 3 & 13)* |

---

### 4. Admin Operations & Control Dashboard

| Admin Dashboard — Flights, Seat Inventory & Revenue |
| :---: |
| ![Admin Dashboard](docs/screenshots/04-admin-dashboard.png)<br>*Manage scheduled flights, seat categories/pricing, bookings, and revenue metrics (PDF Page 4)* |

---

## 🔌 API Endpoints Overview

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register/` | Register a new passenger account |
| `POST` | `/api/v1/auth/login/` | Authenticate user and obtain JWT tokens |
| `POST` | `/api/v1/auth/forgot-password/` | Send password reset link to registered email |
| `POST` | `/api/v1/auth/reset-password/confirm/` | Confirm `uid` + `token` and update password |
| `GET` | `/api/v1/flights/` | Search active, non-expired flights (`origin`, `destination`, `date`) |
| `GET` | `/api/v1/flights/<id>/` | Retrieve flight details, seat categories & seat availability |
| `POST` | `/api/v1/bookings/` | Create reservation & generate PNR |
| `POST` | `/api/v1/payments/create-order/` | Initialize Razorpay payment order |
| `POST` | `/api/v1/payments/verify/` | Verify payment signature & confirm booking |

---

## 🚀 Getting Started

### 1. Backend Setup (Django)

```bash
cd backend-dir
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS/Linux:
# source venv/bin/activate

pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

The API server will start at `http://127.0.0.1:8000`.

### 2. Frontend Setup (React + Vite)

```bash
cd frontend-dir
npm install
npm run dev
```

The React app will start at `http://localhost:5173`.

---

## 🔐 Environment Variables

Create a `.env` file inside `frontend-dir/`:

```env
VITE_API_URL=http://127.0.0.1:8000
VITE_RAZORPAY_KEY_ID=your_razorpay_test_key_id
```

Create a `.env` file inside `backend-dir/`:

```env
SECRET_KEY=your-django-secret-key
DEBUG=True
ALLOWED_HOSTS=127.0.0.1,localhost
CORS_ALLOWED_ORIGINS=http://localhost:5173
RAZORPAY_KEY_ID=your_razorpay_test_key_id
RAZORPAY_KEY_SECRET=your_razorpay_test_key_secret
EMAIL_HOST_USER=your-email@gmail.com
EMAIL_HOST_PASSWORD=your-app-password
```

---

© 2026 **SkyBook**. All rights reserved.
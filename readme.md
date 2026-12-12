# ✈️ SkyBook

**Full-stack flight reservation and airline operations platform.**

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Django](https://img.shields.io/badge/Django-5.x-092E20?logo=django&logoColor=white)
![DRF](https://img.shields.io/badge/DRF-REST_API-A30000)
![MySQL](https://img.shields.io/badge/MySQL-8-4479A1?logo=mysql&logoColor=white)
![Razorpay](https://img.shields.io/badge/Payments-Razorpay-0C2451)

SkyBook lets passengers search flights, choose seats on an interactive cabin map, pay through Razorpay, and receive an instant PNR e-ticket by email. Administrators manage flight schedules, seat inventory, bookings, and revenue from a dedicated dashboard.

---

## Table of Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Security Notes](#security-notes)

---

## Features

**Passengers**

- Registration with admin approval, JWT login, and email-based password reset
- Flight search by origin, destination, and date with live seat availability (expired and cancelled flights are excluded)
- Interactive seat map for First, Business, and Economy cabins with live fare calculation
- Razorpay checkout (cards, netbanking, pay later)
- Instant PNR generation, printable e-tickets, email confirmation, and booking cancellation
- Dashboard for bookings, upcoming trips, pending payments, and automatic full refunds on airline-cancelled flights

**Administrators**

- Live metrics: scheduled flights, total seats, total bookings, and daily, monthly, and yearly revenue
- Flight management: create flights and update status (`SCHEDULED`, `DEPARTED`, `CANCELLED`)
- Seat inventory: add single, comma-separated, or bulk-generated seats per cabin (`ECONOMY`, `BUSINESS`, `FIRST`) with custom pricing

---

## Screenshots

| Register | Forgot Password | Reset Password |
| :---: | :---: | :---: |
| ![Register](./docs/screenshots/create-account.png) | ![Forgot Password](./docs/screenshots/forgot-password.png) | ![Reset Password](./docs/screenshots/reset-password.png) |

| Flight Search | Seat Selection | Razorpay Checkout |
| :---: | :---: | :---: |
| ![Flight Search](./docs/screenshots/flight-search.png) | ![Seat Selection](./docs/screenshots/seat-selection.png) | ![Razorpay Checkout](./docs/screenshots/razorpay-checkout.png) |

| Passenger Dashboard | My Bookings | E-Ticket |
| :---: | :---: | :---: |
| ![Dashboard](./docs/screenshots/passenger-dashboard.png) | ![My Bookings](./docs/screenshots/my-bookings.png) | ![E-Ticket](./docs/screenshots/confirmed-ticket.png) |

| Confirmation Email | Admin Dashboard |
| :---: | :---: |
| ![Email](./docs/screenshots/booking-confirmation-email.jpeg) | ![Admin Dashboard](./docs/screenshots/admin-dashboard.png) |

---

## Architecture

```mermaid
sequenceDiagram
    participant P as Passenger (React)
    participant API as Django REST API
    participant RP as Razorpay
    participant M as SMTP

    P->>API: Search flights
    P->>API: Create booking (selected seats)
    API-->>P: Booking + PNR (payment pending)
    P->>API: Create payment order
    API->>RP: Create order
    RP-->>P: Checkout
    P->>API: Verify payment signature
    API->>RP: Validate
    API-->>P: Booking confirmed
    API->>M: Send PNR confirmation email
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Frontend | React 18, React Router, Tailwind CSS, Vite |
| Backend | Python, Django, Django REST Framework |
| Auth | JWT, Django password reset tokens |
| Payments | Razorpay Checkout and order verification |
| Database | MySQL (Django ORM) |
| Email | Django SMTP |

---

## Project Structure

```text
FlightBooking/
├── backend-dir/
│   ├── api/          # Route mappings and flight search/detail views
│   ├── accounts/     # Registration, JWT login, password reset
│   ├── flights/      # Flight, seat category and seat models; admin endpoints
│   ├── bookings/     # PNR generation, reservations, cancellations
│   ├── payments/     # Razorpay orders, verification, refunds
│   └── manage.py
├── frontend-react/
│   └── flightbooking/
│       ├── src/      # Components, routes, auth context
│       └── package.json
├── docs/screenshots/
└── README.md
```

---

## Getting Started

### Prerequisites

- Python 3.10+
- Node.js 18+
- MySQL 8
- A Razorpay account (test keys are enough for development)

### Backend

```bash
cd backend-dir
python -m venv venv
venv\Scripts\activate          # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

API: `http://127.0.0.1:8000`

### Frontend

```bash
cd frontend-react/flightbooking
npm install
npm run dev
```

App: `http://127.0.0.1:5173`

---

## Environment Variables

**`frontend-react/flightbooking/.env`**

```env
VITE_API_URL=http://127.0.0.1:8000
VITE_RAZORPAY_KEY_ID=your_razorpay_key_id
```

**`backend-dir/.env`**

```env
SECRET_KEY=your-django-secret-key
DEBUG=True
ALLOWED_HOSTS=127.0.0.1,localhost
CORS_ALLOWED_ORIGINS=http://localhost:5173
RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
EMAIL_HOST_USER=your-email@gmail.com
EMAIL_HOST_PASSWORD=your-app-password
```

Create an empty MySQL database and set its credentials in the Django `DATABASES` setting before running migrations.

---

## API Reference

Base path: `/api/v1/`

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/auth/register/` | Register a passenger account |
| `POST` | `/auth/login/` | Obtain JWT tokens |
| `POST` | `/auth/forgot-password/` | Email a password reset link |
| `POST` | `/auth/reset-password/confirm/` | Confirm `uid` and `token`, set new password |
| `GET` | `/flights/` | Search flights (`origin`, `destination`, `date`) |
| `GET` | `/flights/<id>/` | Flight details, seat categories, availability |
| `POST` | `/bookings/` | Create a reservation and generate a PNR |
| `POST` | `/payments/create-order/` | Create a Razorpay order |
| `POST` | `/payments/verify/` | Verify payment signature and confirm booking |

---

## Security Notes

- Never commit `.env` files, `venv/`, or `node_modules/`. Add them to `.gitignore`.
- Payments are confirmed only after server-side verification of the Razorpay signature.
- Set `DEBUG=False` and restrict `ALLOWED_HOSTS` and `CORS_ALLOWED_ORIGINS` in production.
- Use Razorpay live keys and a dedicated SMTP account only in production environments.

---

© 2026 SkyBook. All rights reserved.



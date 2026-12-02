# Echo — Personal Music Streaming Application

A private-first personal music streaming monorepo with a dark-glass React frontend and a Node.js/Express/MongoDB backend.

---

## Structure

```text
Echo/
├── frontend/               # React + Vite application
│   ├── public/             # Static assets & PWA manifest
│   └── src/
│       ├── assets/
│       ├── components/
│       │   ├── common/     # ErrorBoundary, LoadingSystem, ToastContainer, ThemeSync
│       │   ├── layout/     # Sidebar, BottomNav, MobileDrawer
│       │   ├── player/     # FloatingPlayer, MiniPlayer
│       │   └── ui/         # Reusable design-system primitives
│       ├── constants/
│       ├── hooks/
│       ├── layouts/
│       ├── pages/
│       ├── routes/
│       ├── services/
│       ├── store/
│       ├── styles/
│       ├── types/
│       ├── utils/
│       ├── App.jsx
│       └── main.jsx
├── backend/                # Node.js + Express + MongoDB API
│   └── src/
│       ├── config/         # Environment validation & CORS
│       ├── controllers/
│       ├── database/       # Mongoose connection lifecycle
│       ├── middleware/     # Auth, security, not-found, error handler
│       ├── models/
│       ├── routes/
│       ├── services/
│       ├── uploads/
│       ├── utils/          # Logger, ApiError, asyncHandler, JWT helpers
│       ├── validators/
│       ├── app.js
│       └── server.js
├── RULES.md
├── PROJECT_SUMMARY.md
├── README.md
└── .gitignore
```

- **Frontend:** React 19, Vite, Tailwind CSS, Framer Motion, React Router, Zustand, TanStack Query, Axios, React Hook Form.
- **Backend:** Node.js, Express, MongoDB, Mongoose, JWT prep, Helmet, CORS, rate limiting, structured logging.
- **Future Mobile:** PWA support and Capacitor packaging.

---

## Quick Start

### Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

### Backend

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

---

## Development Commands

### Frontend (`frontend/`)
- `npm run dev` — Start Vite dev server
- `npm run build` — Production build
- `npm run lint` — Run `oxlint`
- `npm run preview` — Preview production build

### Backend (`backend/`)
- `npm run dev` — Start Express server with `--watch`
- `npm start` — Start Express server

---

## Future Roadmap

1. Authentication & user profiles (JWT + Mongoose `User` model)
2. Local audio upload pipeline & metadata indexing
3. Persistent playback engine & queue management
4. Playlists, favorites & YouTube link organization
5. PWA offline caching & Capacitor iOS/Android builds

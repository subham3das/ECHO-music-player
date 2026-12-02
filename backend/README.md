# Echo Backend

Node.js, Express, and MongoDB API foundation for **Echo**.

## Setup

```bash
npm install
cp .env.example .env
```

## Scripts

```bash
# Development server with auto-reload
npm run dev

# Production server
npm start
```

## Structure

```text
src/
├── config/       # Environment validation & CORS config
├── controllers/  # Request handlers
├── database/     # Mongoose connection lifecycle
├── middleware/   # Auth, security, not-found, error handler
├── models/       # Mongoose schemas
├── routes/       # Express route definitions
├── services/     # Business logic & storage services
├── uploads/      # Local upload target (gitignored)
├── utils/        # Logger, ApiError, asyncHandler, JWT helpers
├── validators/   # Request payload validation schemas
├── app.js        # Express application setup
└── server.js     # HTTP & DB startup entrypoint
```

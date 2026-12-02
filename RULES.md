# Echo Engineering Rules

Permanent development standards for **Echo** — a personal music streaming web and mobile application.

---

## 1. Project Vision

- Echo is a personal, private-first music streaming platform with a distinct dark-glass product identity.
- It is **not** a Spotify clone: prioritize calm precision, personal curation, offline/local readiness, and future Capacitor mobile parity over social clutter.
- Every technical decision must optimize for maintainability, minimal complexity, and clean separation between UI, state, and transport layers.

## 2. Architecture Rules

- **Strict layer separation:** UI components render state and emit user intent; hooks/stores manage client state; services handle network/storage I/O; utils remain pure functions.
- **No business logic in UI components:** Components under `src/components/` and `src/pages/` must never contain raw Axios calls, complex data transformations, or token parsing.
- **Configuration over hardcoding:** Routes, theme tokens, API endpoints, limits, and labels live in `src/constants/` or environment variables (`VITE_*`).
- **No speculative abstractions:** Follow YAGNI — build only what the active phase requires. Do not add fake APIs, stubbed mock databases, or dead wrappers.
- **Future mobile compatibility:** Avoid desktop-only DOM assumptions (`window.innerWidth` polling, hover-only interactions) so the codebase transitions cleanly to Capacitor and PWA.

## Project Structure Rule

Frontend and backend must always remain separate.

- **Frontend (`frontend/`):** Only UI, state management, and API calls.
- **Backend (`backend/`):** Only business logic, database, authentication, and file handling.
- Never mix backend code inside frontend.
- Never store secrets inside frontend.

## 3. Folder Organization Rules

```text
Echo/
├── frontend/
│   ├── public/
│   └── src/
│       ├── assets/       # Static media, icons, brand SVGs
│       ├── components/   # common/, layout/, player/, ui/
│       ├── constants/    # Routes, navigation items, theme tokens
│       ├── hooks/        # Reusable custom React hooks
│       ├── layouts/      # Page shells (AppLayout)
│       ├── pages/        # Route-level view containers
│       ├── routes/       # AppRoutes router configuration
│       ├── services/     # Axios client & query client
│       ├── store/        # Zustand client/UI state stores
│       ├── styles/       # Global styles & design tokens
│       ├── types/        # Shared type declarations
│       └── utils/        # Pure helper functions
└── backend/
    └── src/
        ├── config/       # Env validation & CORS
        ├── controllers/
        ├── database/     # Mongoose connection lifecycle
        ├── middleware/   # Auth, security, notFound, errorHandler
        ├── models/
        ├── routes/
        ├── services/
        ├── uploads/
        ├── utils/        # ApiError, asyncHandler, logger, jwt
        └── validators/
```

- Place files strictly in their designated domain folder.
- Co-locate component-specific sub-parts only when a single directory stays clean; promote shared elements to `components/ui/`.

## 4. Component Creation Rules

- **Never create unnecessary duplicate components:** Inspect `src/components/` before creating any new component.
- **Components must be reusable:** Parameterize variants, sizes, and states via clean props instead of cloning components.
- **Single responsibility:** Keep components focused and composable. Split large views into small presentational blocks.
- **Forward refs & native semantics:** Prefer native HTML elements (`<button>`, `<input>`, `<dialog>`/accessible roles) and standard props (`className`, `disabled`, ARIA attributes).

## 5. Naming Conventions

- **Components & Pages:** `PascalCase.jsx` (e.g., `FloatingPlayer.jsx`, `LibraryPage.jsx`).
- **Hooks:** `camelCase.js` prefixed with `use` (e.g., `useMediaQuery.js`).
- **Stores:** `camelCase.js` prefixed with `use` and suffixed with `Store` (e.g., `useUIStore.js`, `useToastStore.js`).
- **Services, Utils, Constants:** `camelCase.js` (e.g., `apiClient.js`, `cn.js`, `routes.js`).
- **CSS / Design Tokens:** `kebab-case` custom properties prefixed with `--echo-` when custom.
- **Variables & Functions:** Descriptive `camelCase`; boolean flags prefixed with `is`, `has`, or `can`.

## 6. State Management Rules

- **Server state vs. Client state:**
  - Remote/async server data belongs in **TanStack Query** (`useQuery`, `useMutation`). Never mirror server caches manually in Zustand.
  - Ephemeral client/UI state (drawer open state, theme preference, active modal, toasts, player shell state) belongs in **Zustand**.
  - Form state belongs in **React Hook Form**.
- Keep Zustand stores modular and expose narrow selector hooks to prevent unnecessary re-renders.

## 7. API Handling Rules

- All HTTP requests must go through the centralized Axios instance in `src/services/apiClient.ts`.
- Base URLs, timeouts, and credentials must come from environment config (`import.meta.env.VITE_API_BASE_URL`).
- Request/response interceptors handle auth headers and normalized error extraction in one place.
- Never embed raw `fetch` or `axios` calls inside components.

## 8. Error Handling Rules

- Wrap the application and route tree in a React `ErrorBoundary` to catch unexpected render failures gracefully.
- Normalize API errors into a predictable shape (`ApiError`) in `services/` before surfacing to UI or toast notifications.
- Every async user action must surface clear loading, empty, and error states — never fail silently.

## 9. Security Rules

- **Keep environment variables secure:** Never commit `.env` files; maintain `.env.example` with placeholder keys only.
- Only expose public client variables prefixed with `VITE_`; secrets (JWT keys, DB URIs, OAuth secrets) belong exclusively on the backend.
- Sanitize and validate all user inputs (file types, sizes, YouTube URLs) on both client and server boundaries.
- Never render unsanitized HTML (`dangerouslySetInnerHTML`) or trust external URLs without validation.

## 10. Performance Rules

- Lazy-load route pages when feature modules grow to keep the initial bundle fast.
- Use CSS transitions and GPU-composited Framer Motion properties (`transform`, `opacity`) over layout-thrashing animations.
- Memoize expensive derived computations only when profiling or clear re-render cost justifies it.
- Keep dependencies minimal; prefer native browser APIs and Tailwind utilities over heavy third-party wrappers.

## 11. UI/UX Rules

- Adhere strictly to Echo's dark-glass palette (`#09090B` background, `#18181B` surface, `#7C3AED` primary, `#06B6D4` secondary, `#FF6B6B` highlight).
- Typography: `Space Grotesk` for headings/display, `Inter` for body/UI text.
- Maintain generous spacing, subtle borders (`white/10`), crisp focus-visible rings for keyboard accessibility, and clear visual hierarchy.
- Always provide immediate feedback (toasts, skeletons, progress indicators) for state changes.

## 12. Mobile Responsiveness Rules

- Design mobile-first and verify both desktop (`>= 768px`) and mobile (`< 768px`) layouts for every view.
- Desktop uses the persistent `Sidebar` + `FloatingPlayer`; mobile uses `BottomNav` + `MobileDrawer` + `MiniPlayer` with safe-area padding (`env(safe-area-inset-bottom)`).
- Ensure minimum `44x44px` touch targets on mobile controls and avoid hover-dependent actions.

## 13. Code Quality Standards

- Keep modules strict, well-typed via `src/types/` JSDoc/declarations, and clean of unused variables or dead imports.
- Run `npm run build` and `npm run lint` in `frontend/` and startup checks in `backend/` before considering any task complete.
- Keep functions small, readable, and free of dead code or commented-out blocks.
- **Mandatory Living Docs:** Every completed feature or architectural change must update `PROJECT_SUMMARY.md`.

# Echo Project Summary

## Project Goal

Build **Echo**, a private-first personal music streaming application with a premium dark-glass identity where users can upload their own music files, organize songs, create playlists, save YouTube music links, play music anytime, and later ship as a PWA and Capacitor mobile application.

## Current Version

`0.14.0-cover-artwork-management`

## Current Architecture

Frontend:
React application (`frontend/`, Vite + Tailwind CSS + React Router + Zustand + Axios + React Hook Form + Framer Motion)

Backend:
Express API (`backend/`, Node.js + Express + MongoDB + Mongoose)

## Completed

- ✅ Root project structure created
- ✅ Frontend separated (`frontend/`)
- ✅ Backend separated (`backend/`)
- ✅ Development standards documented (`RULES.md`, `README.md`, `.gitignore`)
- ✅ Backend server setup
- ✅ MongoDB connection
- ✅ Environment validation
- ✅ User authentication
- ✅ JWT middleware
- ✅ Security middleware
- ✅ Error handling
- ✅ Song model
- ✅ Audio upload system
- ✅ Local storage provider
- ✅ Song CRUD APIs
- ✅ Audio streaming endpoint
- ✅ File validation
- ✅ Playlist system
- ✅ Favorite system
- ✅ YouTube saved library
- ✅ Listening history model
- ✅ Frontend API layer
- ✅ Authentication UI
- ✅ Zustand auth state
- ✅ Protected routing
- ✅ Backend frontend connection
- ✅ Song library UI
- ✅ Upload UI
- ✅ Frontend song API integration
- ✅ Song management interface
- ✅ Global audio engine
- ✅ Persistent player
- ✅ Queue system
- ✅ Desktop player
- ✅ Mobile player
- ✅ Playlist UI
- ✅ Favorites UI
- ✅ Playlist management frontend
- ✅ Library organization
- ✅ YouTube Library UI
- ✅ YouTube playback support
- ✅ Mixed audio queue
- ✅ Settings page
- ✅ Unified music library
- ✅ Local + YouTube tracks in one library
- ✅ Unified track model for frontend
- ✅ YouTube playlist import
- ✅ Bulk YouTube track creation
- ✅ Duplicate protection
- ✅ Playlist-to-library import
- ✅ Automatic music metadata detection
- ✅ Artist/title extraction
- ✅ Artwork extraction
- ✅ Unified metadata system
- ✅ Custom song cover upload
- ✅ Edit song metadata
- ✅ Editable artwork
- ✅ Local disk audio & cover artwork storage (`backend/uploads/`)

## Tech Stack

- **Frontend (`frontend/`):** React 19, Vite 8, Tailwind CSS v4, Framer Motion, React Router, Zustand, TanStack Query, Axios, React Hook Form, Lucide React
- **Backend (`backend/`):** Node.js, Express, MongoDB, Mongoose, JWT (`jsonwebtoken`), bcrypt (`bcryptjs`), Joi validation, Multer (`diskStorage`), `music-metadata`, Helmet, CORS, rate limiting (`express-rate-limit`), `cookie-parser`, dotenv, structured JSON logger
- **Future Mobile:** PWA (`manifest.webmanifest`) and Capacitor

## Completed Features

- **Cover Artwork & Local Disk Storage (`backend/src/` + `frontend/src/`):**
  - `backend/src/services/storageService.js` + `middleware/uploadMiddleware.js` + `controllers/songController.js` + `app.js` — Added custom cover image uploads (`jpg`/`jpeg`/`png`/`webp`, max `5MB`) on `POST /api/songs/upload` and `PATCH /api/songs/:id` using Multer `diskStorage` under `backend/uploads/audio` and `backend/uploads/covers`, storing relative paths in MongoDB and serving covers via Express static middleware (`/uploads/covers`)
  - `frontend/src/pages/Upload.jsx` — Added Song Preview card (cover preview, title, artist, album, duration) and custom `[ Upload Cover Image ]` selector + drag-and-drop
  - `frontend/src/components/song/EditSongModal.jsx` + `AddToPlaylistModal.jsx` — Edit `Cover Image` (Replace/Remove/Drag-and-Drop), `Title`, `Artist`, `Album`, `Genre`, and `Year` cleanly from 3-dot menus across Library, Home, Favorites, and PlaylistDetail
  - Real-time artwork/metadata synchronization across `songStore.js`, `libraryStore.js`, `playerStore.js`, `favoriteStore.js`, and `playlistStore.js` (zero page reload)
- **Unified Music Metadata System (`backend/src/`):**
  - `src/services/metadataService.js` — Unified `extractAudioMetadata()`, `extractYoutubeMetadata()`, `normalizeMetadata()`, `cleanMediaTitle()`, `parseFilenameMetadata()`, and `generateFallbackArtwork()` (SVG initials/Echo gradient)
  - Embedded audio ID3 tag + cover artwork extraction (`title`, `artist`, `album`, `genre`, `year`, embedded `picture` -> `coverImage`), plus filename intelligence (`Artist - Title.mp3`, `snake_case.mp3`), channel-aware YouTube title/artist separation (`Song Name - Artist`, `Artist - Song Name`, `Song Name | Artist`, `Song Name by Artist`), and smart title cleaning (`(Official Video)`, `Official Audio`, `Lyrics`, `Visualizer`, `Audio`, `HD`, `4K`, `Music Video`)
  - Consistent `artist`-first mapping across `libraryService.js`, `playerStore.js`, `YouTube.jsx`, and `PlaylistDetail.jsx` (`artist` never swapped with `title` or overwritten by `channel`)
  - Updated `YoutubeTrack` schema (`artist`, `album`, `coverImage`), `Song` (`year`, `{ uploadedBy, title, artist }` duplicate index), and normalized `GET /api/library` (`{ id, type, title, artist, album, thumbnail, duration }`)
- **Unified Library Backend (`backend/src/`):**
  - `src/services/libraryService.js` + `src/controllers/libraryController.js` + `src/routes/libraryRoutes.js` — Protected `GET /api/library` combining `Song` (`type: "audio"`) and `YoutubeTrack` (`type: "youtube"`) without merging database models, with unified search and artist/channel filtering
- **YouTube Playlist Import (`backend/src/` + `frontend/src/`):**
  - `backend/src/models/YoutubeTrack.js` — Added `sourceType` (`"single" | "playlist"`, default `"single"`), `youtubePlaylistId`, `sourcePlaylistName`, and compound `{ addedBy: 1, youtubeId: 1 }` index
  - `backend/src/services/youtubePlaylistService.js` + `youtubeService.js` + `youtubeController.js` — `POST /api/youtube` accepts `{ url }` (or `youtubeUrl`) and optional `mode`, detects single vs playlist (`youtube.com/watch`, `youtu.be`, `youtube.com/playlist`), fetches playlist metadata & videos without downloading files, prevents duplicate `(addedBy, youtubeId)` tracks, and returns `{ type: "single", duplicate, track }` or `{ type: "playlist", playlistId, playlistName, totalCount, addedCount, skippedCount, tracks }`
  - `frontend/src/components/youtube/AddYoutubeModal.jsx` — Dual `Add Song` / `Import Playlist` tabs, automatic URL detection, `"Importing playlist..."` progress state, `addedCount/totalCount songs added` summary, and automatic `useLibraryStore.fetchLibrary()` refresh
  - `frontend/src/pages/YouTube.jsx` — Unified `TrackCard` playback, queue actions, and `useLibraryStore` sync on delete
- **Unified Library Frontend (`frontend/src/`):**
  - `src/services/libraryService.js` + `src/store/libraryStore.js` — `getLibrary()`, `fetchLibrary()`, `removeTrack()`, `clearLibrary()`
  - `src/components/song/TrackCard.jsx` — Unified track card replacing `SongCard.jsx`, supporting both `type: "audio"` and `type: "youtube"` with source badge, Play, Favorite (for audio), Add to queue, Play next, Remove from playlist, and Delete
  - `src/pages/Library.jsx` & `src/pages/Home.jsx` — Powered by `/api/library` (`Continue Listening`, `Recently Added`, `Quick Library`, and `My Library` display Local audio + YouTube tracks together)
  - `src/pages/PlaylistDetail.jsx` & `src/pages/Favorites.jsx` — Updated to `TrackCard`; playlists support mixed Local + YouTube playback

## In Progress

- None (Cover Artwork Management completed and verified)

## Pending Features

- Listening history API & recent activity UI
- Offline PWA service worker caching and Capacitor native mobile builds (iOS & Android)

## Future Roadmap

1. **Phase 11 — Listening History & Analytics:** Expose `/api/history` endpoints from `listeningHistoryService.js` and record track plays automatically.
2. **Phase 12 — PWA & Capacitor Mobile:** Offline audio caching, Media Session API lock-screen controls, and Capacitor native iOS/Android packaging.

## Database Design

Implemented (`backend/src/models/`, kept cleanly separated):
- `users`, `songs`, `playlists` (`songs` + `youtubeTracks`), `favorites`, `youtubetracks`, `listeninghistories`

## API Documentation

### Connected Frontend -> Backend APIs
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- `GET /api/library` (unified `Song` + `YoutubeTrack` stream with `{ id, type, title, artist, album, thumbnail, duration }`)
- `POST /api/songs/upload` (accepts optional `coverImage`), `GET /api/songs`, `GET /api/songs/:id`, `PATCH /api/songs/:id` (multipart metadata + `coverImage`/`removeCover`), `GET /api/songs/covers/:file`, `GET /api/songs/:id/stream`, `DELETE /api/songs/:id`
- `POST /api/playlists`, `GET /api/playlists`, `GET /api/playlists/:id`, `PATCH /api/playlists/:id`, `DELETE /api/playlists/:id`, `POST/DELETE /api/playlists/:id/songs/:songId`, `POST/DELETE /api/playlists/:id/youtube/:trackId`
- `GET /api/favorites`, `POST /api/favorites/:songId`, `DELETE /api/favorites/:songId`
- `POST /api/youtube` (accepts `{ url }` or `{ youtubeUrl }` + optional `mode`; returns `{ type: "single", duplicate, track }` or `{ type: "playlist", addedCount, totalCount, skippedCount, tracks }`), `GET /api/youtube`, `DELETE /api/youtube/:id`

## Important Decisions

- **Preserved Database Models:** `Song` and `YoutubeTrack` remain separate MongoDB collections while `GET /api/library` projects both into a single sorted frontend track schema (`type: "audio" | "youtube"`).
- **Single TrackCard Component:** Replaced `SongCard.jsx` with `TrackCard.jsx` to eliminate card duplication across `Home`, `Library`, `Favorites`, and `PlaylistDetail`.

## Known Issues

- Running multiple `mongodb-memory-server` test files concurrently on Windows can exhaust `mongod` startup; both `backend` and `frontend` test commands should use `--test-concurrency=1`.

## Last Updated

2026-12-02

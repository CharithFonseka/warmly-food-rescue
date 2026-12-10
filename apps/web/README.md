# Warmly web demo

The React/Vite app follows the mobile layout, colors, food photo, and key interaction patterns from the Warmly Figma prototype. Its role switcher calls the real demo API; the screens do not fake state transitions in browser memory.

From the repository root, run `npm run dev:demo` and `npm run dev:web` in separate terminals, then open `http://127.0.0.1:5173`. The Vite proxy sends `/api` requests to the local Node demo server. See `../../docs/DEMO.md` for the journey and limits.

The app also shows offer expiry, pending handover guidance, safe-stop reasons, participant-only uploaded photos, and a corrected-draft retry path. `npm run test -w @warmly/web` runs the screen journey against the Worker API.

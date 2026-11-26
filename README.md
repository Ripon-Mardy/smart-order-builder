# Build Your Breakfast

A small breakfast ordering app. You pick your items, build a cart, see the price update live, and place an order. There's also a sales assistant page that talks to Gemini.

There's no real backend. All the API calls are faked in the browser with MSW, so you can run it without setting up a server.

## Tech used

- React 19 + TypeScript
- Vite
- Tailwind CSS
- React Router
- MSW (mock API)
- Gemini API (for the assistant)
- Vitest + Testing Library (tests)
- lucide-react (icons)

## Install

You need Node.js (v20 or newer) and npm.

```bash
git clone <repo-url>
cd build-your-breakfast
npm install
```

Then copy the env file:

```bash
cp .env.example .env
```

If you want the assistant page to work, put your Gemini key in `.env`:

```
VITE_GEMINI_API_KEY=your-key-here
```

The rest of the app works fine without it.

## Run

```bash
npm run dev
```

Open http://localhost:5173 in your browser.

## Other commands

```bash
npm run build      # production build
npm run preview    # preview the build
npm test           # run tests
npm run lint       # check code
```
# smart-order-builder

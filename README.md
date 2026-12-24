# Vintech CRM

A web CRM for managing WhatsApp customer conversations. This is an earlier, unfinished project, tested only with test numbers and never used in production.

## Features
- Chat inbox with realtime updates, bot and manual modes
- Media messages (image, audio, video, document)
- CRM board with stages: New, Contacted, Closing, Returning customer
- Dashboard with contact and order data

## Tech stack
- React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, Recharts
- Supabase (database and realtime)
- Integrations: Evolution API (WhatsApp), n8n webhooks

## Run locally
    npm install
    npm run dev

Set these in `.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_BACKEND_URL`, `VITE_N8N_BOT_WEBHOOK`, `VITE_N8N_MANUAL_WEBHOOK`, `VITE_N8N_MEDIA_WEBHOOK`, `VITE_WA_INSTANCE`, `VITE_EVOLUTION_API_URL`, `VITE_EVOLUTION_API_KEY`.

## Production
    npm run build
    node server.cjs

## Status and limitations
- External services (Supabase, Evolution API, n8n, backend) are required and are not provisioned by this repository.
- Keys and server addresses have been replaced with placeholders.
- Variables prefixed with `VITE_` are visible in the browser, so secret API keys should be moved to a server.

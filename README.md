# DR. Bilal Rao — Homoeopathic Clinic Website & Practice Management App

A single responsive web application and installable Android/Desktop **Progressive Web App (PWA)** backed by **Firebase Authentication + Cloud Firestore** (free Spark plan — no paid backend infrastructure required).

## Architecture Overview

- **One app, one shareable URL**:
  - **Public Clinic Website (`/`)**: Unauthenticated access showing clinic info, doctor profiles, schedule, contact details, appointment request form, and clear **DOCTOR LOGIN** and **STAFF LOGIN** entry points.
  - **Doctor Portal (`/login/doctor`)**: Email/Password sign-in (+ Forgot Password) and Google Sign-In for the bootstrapped Owner Doctor account. Full access to clinical notes, consultations, prescriptions, follow-ups, pharmacy, Payments & Finance, Settings, and team management.
  - **Staff Portal (`/login/staff`)**: Email/Password sign-in (+ Forgot Password). Operational access only: book/convert appointments, register patients, issue OPD tokens, view/print prescriptions from `/prescriptions`, manage follow-ups, and view/update pharmacy stock.
- **Hard Privacy Split in Firestore**:
  - `/consultations/{id}` and `/consultations/{id}/versions/*` (private complaints, vitals, clinical notes, fees) are **Doctor-only**.
  - `/prescriptions/{id}` holds only staff-safe prescription details (remedies, potency, dosage, duration, instructions, dietary advice, follow-up date) for **Staff read-only/print** access.
  - `/invoices`, `/payments`, `/expenses`, and `/counters/invoice_seq` are **Doctor-only**.
  - `/users/{uid}` and `/staff_directory/{uid}` control roles. No unrestricted public registration; Doctors create Staff/Doctor accounts from **Settings → Users & Roles** using an isolated secondary Firebase App instance so the Doctor stays signed in.
- **PWA Safety**:
  - Configured via `vite-plugin-pwa` (`registerType: 'prompt'`, static asset precaching only).
  - Strictly uses `NetworkOnly` for `firestore.googleapis.com`, `identitytoolkit.googleapis.com`, and `securetoken.googleapis.com` — **never caches private patient records or auth tokens**.
  - Includes real PNG icons (`192x192`, `512x512`, maskable, Apple touch icon), in-app install button, offline indicator banner, and service worker update prompt.

## Firebase Identifiers

- **Project ID**: `gen-lang-client-0031891560`
- **Firestore Database ID**: `ai-studio-ed6f8637-d4df-48f0-956d-09127ae33109`
- **Bootstrapped Primary Owner Email**: `daniscalaris@gmail.com`

## Required One-Time Firebase Console Setup

1. Open [Firebase Console](https://console.firebase.google.com/project/gen-lang-client-0031891560/authentication/providers).
2. Under **Authentication → Sign-in method**, enable **Email/Password** (leave Google enabled for the bootstrapped Owner Doctor).
3. Under **Authentication → Settings → Authorized domains**, verify your deployed Firebase Hosting domain (and any custom domain) is listed.
4. Set a password for the Owner Doctor account if using Email/Password, or continue signing in via Google on `/login/doctor`.

## Local Development & Build

```bash
npm install
npm run dev      # Local dev server (PWA SW disabled in dev to avoid stale caches)
npm run build    # Production build into dist/ with service worker & manifest
npm run lint     # Type/syntax/ESLint verification
```

## Deploying to Firebase Hosting & Firestore

Install the Firebase CLI once (`npm install -g firebase-tools`), sign in (`firebase login`), then run:

```bash
npm run build
firebase deploy --only hosting,firestore:indexes,firestore:rules
```

After deploying, open the live URL on:
- **Desktop browser**: Chrome/Edge shows the **Install App** button.
- **Android phone**: Chrome opens the website and prompts **Add to Home screen / Install app** for full-screen standalone clinic use.

## Important Security & Production Notes

- Review and test `firestore.rules` with real Doctor and Staff accounts (or the Firebase Emulator Suite) before broad clinic rollout.
- Public appointment requests are validated for required fields and length limits, and never expose private patient records.
- Tax, discount, refund policies, and SMS/WhatsApp reminders remain configurable/manual and require client approval before enabling paid integrations.

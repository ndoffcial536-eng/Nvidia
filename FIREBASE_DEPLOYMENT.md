# NVIDIA Crypto Investment Platform — Configuration & Deployment Guide

## 1. Firebase Authentication Providers
In the Firebase Console (`gen-lang-client-0441536969`):
1. Open **Authentication → Sign-in method**.
2. **Google** is provisioned automatically.
3. Enable **Email/Password** (click *Add new provider → Email/Password → Enable*) so users can register, sign in, and reset passwords with email and password.

## 2. Firestore Configuration & Security Rules
- Database configuration is stored in `firebase-applet-config.json` (including `firestoreDatabaseId`).
- Hardened security rules are defined in `firestore.rules` and schema definitions in `firebase-blueprint.json`.
- Deploy updated rules anytime using:
  ```bash
  firebase deploy --only firestore:rules
  ```

## 3. Cloud Functions (Optional Blaze Plan Upgrade)
Deployable TypeScript Cloud Functions are located in `/functions`:
```bash
cd functions
npm install
npm run build
firebase deploy --only functions
```

## 4. Environment Variables
See `.env.example`:
- `GEMINI_API_KEY`: Optional server-side environment secret (not exposed to client).
- `APP_URL`: Public URL of the deployed application.

## 5. Build & Start Production Server
```bash
npm install
npm run build
npm start
```
The Express server (`server.ts`) serves the built SPA on port `3000` and exposes `/api/market` for real-time BTC/USDT, ETH/USDT, BNB/USDT, and LTC/USDT market feeds.

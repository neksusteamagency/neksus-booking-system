# Neksus Booking

## First-time Firebase setup (once per Firebase project)
1. Firebase console → Authentication → Sign-in method → enable **Email/Password**.
2. Firestore Database → create database (production mode).
3. Deploy the rules: `npx firebase-tools deploy --only firestore:rules` (or paste `firestore.rules` into the console Rules tab).
4. `npm install && npm run dev`, open the app, and use **Set up your business** to create the owner account.
   Do this straight away: the first sign-up claims the business.

## Per-client deployment
Each deployment = a Firebase config + a `BUSINESS_ID`. Set them in `.env`:
```
VITE_BUSINESS_ID=clinic-beirut
# optional: only when the client uses their own Firebase project
VITE_FIREBASE_API_KEY=...  VITE_FIREBASE_AUTH_DOMAIN=...  VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...  VITE_FIREBASE_SENDER_ID=...  VITE_FIREBASE_APP_ID=...
```
`VITE_DEMO=true` runs with local demo data and no login.

## Team and roles
Admins add people under **Team** (invite by email; the person sets their own password from the email).
- **Admin**: everything. **Receptionist**: all bookings, clients, packages and payments.
- **Provider**: sees only bookings assigned to their staff profile (create the profile on the Staff page first) and can update status and notes.
Each person needs their own email address.

## App Check (protects the public booking and signup pages)
1. Create a reCAPTCHA v3 key at https://www.google.com/recaptcha/admin (add your domain and `localhost`).
2. Firebase console → App Check → register the web app with that key.
3. Put the site key in `.env`: `VITE_RECAPTCHA_SITE_KEY=...`
4. Local dev: run the app, copy the debug token printed in the browser console into App Check → Manage debug tokens.
5. After a day of normal use, open App Check → APIs and click **Enforce** for Cloud Firestore (and Authentication if offered).

## Reminders, waitlist, schedules
- Reminders are manual: **Appointments** lists what is due (days ahead set in Settings) with a WhatsApp button that opens a pre-filled message. Nothing is sent automatically.
- Staff page → **Schedule**: per-person hours, days off and services offered.
- Waitlist: customers join from the booking page when a day is full; staff see when a spot opens and can message or book them.
- After updating, redeploy the rules and open the app once as admin or receptionist (a one-time background step updates older appointments).

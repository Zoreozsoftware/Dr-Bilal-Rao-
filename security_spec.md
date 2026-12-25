# Security Specification — DR. Bilal Rao Clinic System

## Roles & Trust Model

- **Active Roles**:
  - `doctor` / `owner_admin`: Full clinical, operational, finance, website CMS, audit log, and staff management privileges.
  - `staff` (and legacy operational aliases `receptionist`, `pharmacy_staff`, `finance_staff` mapped to operational staff): Patient registration, appointment request conversion, OPD token queue, read-only/print access to `/prescriptions`, follow-ups, and pharmacy stock operations.
  - `pending`: Authenticated but awaiting Doctor approval. No clinic data access.
- **Primary Owner Protection**:
  - Bootstrapped admin email `daniscalaris@gmail.com` requires `request.auth.token.email_verified == true` in `firestore.rules` and cannot be demoted or deactivated in the Settings UI.
- **No Unrestricted Public Signup**:
  - Login pages expose Sign In and Password Reset only.
  - New Staff/Doctor accounts are provisioned by a Doctor in **Settings → Users & Roles** using a temporary secondary Firebase App instance (Spark plan compatible, no Admin SDK required).

## Collection Access Matrix

| Collection | Public (Anon) | Staff (Active) | Doctor / Owner Admin |
| :--- | :---: | :---: | :---: |
| `public_content/*` | Read | Read | Read / Write |
| `appointments/*` | Create (validated) | Read / Update | Read / Update / Delete |
| `settings/*` | Read (`clinic` non-PII) | Read | Read / Write |
| `users/{uid}` | None | Read own / Update display prefs only | Read / Create / Update |
| `staff_directory/{uid}` | None | Read / Update own `displayName` | Read / Create / Update |
| `patients/*` | None | Read / Create / Update | Read / Create / Update |
| `opd_tokens/*` | None | Read / Create / Update | Read / Create / Update |
| `consultations/*` + `versions/*` | None | **Denied** | Read / Create / Update (no `finalised` → `draft` downgrade) |
| `prescriptions/*` | None | **Read-only** | Read / Create / Update (no `finalised` → `draft` downgrade) |
| `follow_ups/*` | None | Read / Create / Update | Read / Create / Update |
| `remedies/*` & `stock_movements/*` | None | Read / Create / Update | Read / Create / Update |
| `invoices/*`, `payments/*`, `expenses/*`, `counters/invoice_seq` | None | **Denied** | Read / Create / Update (delete expenses only) |
| `audit_logs/*` | None | Create (own actor) | Read / Create |

## Key Rule Guarantees

1. **Clinical Privacy Split**: Private complaints, vitals, `clinicalNotes`, and fees exist only under `/consultations`, completely inaccessible to Staff.
2. **Prescription Integrity**: Finalised consultations and prescriptions cannot be downgraded back to `draft`; corrections preserve version history.
3. **Invoice Math Validation**: `firestore.rules` verifies `subtotalMinor - discountMinor + taxMinor == totalMinor`, `paidMinor <= totalMinor`, and `dueMinor == totalMinor - paidMinor`. `voidInvoice()` marks `status: 'void'` while preserving `dueMinor` for auditability.
4. **Atomic Counters**: Daily OPD token numbers and invoice sequence numbers are allocated inside Firestore transactions.
5. **PWA Storage Safety**: Service worker strictly uses `NetworkOnly` for Firebase Auth and Firestore APIs so sensitive patient records are never cached in browser Cache Storage.

## Pre-Launch Verification Reminder

Always review and test `firestore.rules` against both Doctor and Staff accounts (including cross-role denial checks on `/consultations`, `/invoices`, `/payments`, and `/expenses`) before sharing the application broadly.

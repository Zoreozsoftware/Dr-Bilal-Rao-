import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  QrCode,
  ShieldCheck,
  Stethoscope,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { submitAppointmentRequest } from '../lib/clinicApi';
import { isValidSafeUrl } from '../lib/utils';
import { btnPrimary, btnSecondary, FormField, inputClass, Modal } from '../components/ui';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { useToast } from '../components/Toast';

export default function PublicSite() {
  const { publicClinic, firebaseUser } = useAuth();
  const { notify } = useToast();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [portalModalOpen, setPortalModalOpen] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredDay, setPreferredDay] = useState('Monday');
  const [preferredTime, setPreferredTime] = useState('Morning');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const hasValidMapUrl = isValidSafeUrl(publicClinic.mapUrl);
  const cleanPhone = publicClinic.phone.replace(/[^0-9+]/g, '');
  const cleanWhatsapp = publicClinic.whatsapp.replace(/[^0-9]/g, '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (fullName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (phone.trim().length < 6) {
      setFormError('Please enter a valid contact phone number.');
      return;
    }
    setSubmitting(true);
    try {
      const refId = await submitAppointmentRequest({
        fullName: fullName.trim(),
        phone: phone.trim(),
        preferredDay,
        preferredTime,
        reason: reason.trim(),
      });
      setSubmittedRef(refId);
      setFullName('');
      setPhone('');
      setReason('');
      notify('Appointment request received by clinic reception.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit request right now.';
      setFormError(msg);
      notify('Could not submit request. Please try again.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur border-b border-border-hairline">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="font-display text-lg font-bold tracking-tight text-deep whitespace-nowrap shrink-0">
            {publicClinic.clinicName || 'DR. Bilal Rao'}
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted">
            <a href="#doctors" className="hover:text-deep transition-colors whitespace-nowrap shrink-0">Doctors</a>
            <a href="#schedule" className="hover:text-deep transition-colors whitespace-nowrap shrink-0">Schedule</a>
            <a href="#portal" className="hover:text-deep transition-colors whitespace-nowrap shrink-0">Patient Portal</a>
            <a href="#contact" className="hover:text-deep transition-colors whitespace-nowrap shrink-0">Contact</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            {firebaseUser ? (
              <Link to="/app/dashboard" className={btnPrimary}>
                Open Workspace
              </Link>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  to="/login/doctor"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-deep hover:opacity-95 rounded-lg transition-opacity whitespace-nowrap shrink-0"
                >
                  <Stethoscope className="w-3.5 h-3.5" />
                  DOCTOR LOGIN
                </Link>
                <Link
                  to="/login/staff"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-primary hover:bg-primary-hover rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Users className="w-3.5 h-3.5" />
                  STAFF LOGIN
                </Link>
              </div>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 rounded-lg text-ink hover:bg-soft cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-border-hairline bg-surface px-5 py-3 flex flex-col gap-2 text-sm font-medium text-ink">
            <a href="#doctors" onClick={() => setMobileMenuOpen(false)} className="py-2">Doctors</a>
            <a href="#schedule" onClick={() => setMobileMenuOpen(false)} className="py-2">Schedule</a>
            <a href="#portal" onClick={() => setMobileMenuOpen(false)} className="py-2">Patient Portal</a>
            <a href="#contact" onClick={() => setMobileMenuOpen(false)} className="py-2">Contact</a>
            <div className="pt-2 mt-1 border-t border-border-hairline grid grid-cols-2 gap-2">
              <Link
                to="/login/doctor"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-deep rounded-lg"
              >
                <Stethoscope className="w-3.5 h-3.5" />
                DOCTOR LOGIN
              </Link>
              <Link
                to="/login/staff"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white bg-primary rounded-lg"
              >
                <Users className="w-3.5 h-3.5" />
                STAFF LOGIN
              </Link>
            </div>
            <div className="pt-1">
              <PWAInstallButton className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-deep bg-soft rounded-lg" />
            </div>
          </div>
        )}
      </header>

      <main id="top">
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 py-14 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-sm font-medium text-primary mb-3">
                Homoeopathic Clinic &middot; Consultation &amp; Follow-Up Care
              </p>
              <h1 className="font-display text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.1] font-bold tracking-tight text-deep mb-5">
                {publicClinic.tagline}
              </h1>
              <p className="text-base leading-relaxed text-muted max-w-[62ch] mb-8">
                {publicClinic.intro}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <a href="#contact" className={btnPrimary}>
                  Request Appointment
                  <ArrowRight className="w-4 h-4" />
                </a>
                <a href="#schedule" className={btnSecondary}>
                  View Weekly Schedule
                </a>
                <PWAInstallButton />
              </div>

              {!firebaseUser && (
                <div className="mt-7 pt-6 border-t border-border-hairline">
                  <p className="text-xs font-medium text-muted mb-3">Clinic Team Access</p>
                  <div className="grid grid-cols-1 xs:grid-cols-2 sm:flex sm:flex-wrap gap-3">
                    <Link
                      to="/login/doctor"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-deep hover:opacity-95 rounded-lg transition-opacity"
                    >
                      <Stethoscope className="w-4 h-4" />
                      DOCTOR LOGIN
                    </Link>
                    <Link
                      to="/login/staff"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover rounded-lg transition-colors"
                    >
                      <Users className="w-4 h-4" />
                      STAFF LOGIN
                    </Link>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col">
              <div className="h-full bg-surface border border-border-hairline rounded-xl p-7 flex flex-col justify-between gap-6">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink mb-4">
                    Clinic Information
                  </h2>
                  <div className="space-y-4 text-sm">
                    <div className="flex items-start gap-3">
                      <MapPin className="w-4 h-4 text-primary shrink-0 mt-1" />
                      <div>
                        <p className="font-medium text-ink">Clinic Address</p>
                        <p className="text-muted mt-0.5 leading-snug">{publicClinic.address}</p>
                        {hasValidMapUrl ? (
                          <a
                            href={publicClinic.mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline mt-1 text-xs font-medium"
                          >
                            Open in Google Maps
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <p className="text-xs text-muted mt-1">Map link to be configured in Settings.</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-3 pt-4 border-t border-border-hairline">
                      <Phone className="w-4 h-4 text-primary shrink-0 mt-1" />
                      <div>
                        <p className="font-medium text-ink">Telephone &amp; Reception</p>
                        {cleanPhone.length >= 6 ? (
                          <a href={`tel:${cleanPhone}`} className="text-deep hover:underline mt-0.5 block tabular-nums">
                            {publicClinic.phone}
                          </a>
                        ) : (
                          <p className="text-muted mt-0.5">{publicClinic.phone}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-start gap-3 pt-4 border-t border-border-hairline">
                      <Clock className="w-4 h-4 text-primary shrink-0 mt-1" />
                      <div>
                        <p className="font-medium text-ink">Consultation Model</p>
                        <p className="text-muted mt-0.5">
                          Daily sequential OPD tokens, structured case records, and scheduled follow-up reviews.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {cleanWhatsapp.length >= 8 && (
                  <a
                    href={`https://wa.me/${cleanWhatsapp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={btnSecondary + ' w-full'}
                  >
                    <MessageCircle className="w-4 h-4" />
                    Message on WhatsApp
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Quiet 3-column principles strip below hero */}
          <div className="grid sm:grid-cols-3 gap-6 mt-12 pt-8 border-t border-border-hairline text-sm">
            <div>
              <p className="font-semibold text-ink">01. Structured Case Taking</p>
              <p className="text-muted mt-1 leading-relaxed">
                Symptoms, vital observations, prescriptions, and dietary instructions kept together cleanly.
              </p>
            </div>
            <div>
              <p className="font-semibold text-ink">02. Sequential OPD Queue</p>
              <p className="text-muted mt-1 leading-relaxed">
                Unique daily token numbering prevents mix-ups and helps reception track consultation progress.
              </p>
            </div>
            <div>
              <p className="font-semibold text-ink">03. Protected Private Records</p>
              <p className="text-muted mt-1 leading-relaxed">
                Clinical files stay behind role-based staff authentication and are never exposed publicly.
              </p>
            </div>
          </div>
        </section>

        {/* Doctors Section */}
        <section id="doctors" className="bg-surface border-y border-border-hairline py-16">
          <div className="max-w-6xl mx-auto px-5 sm:px-8">
            <div className="max-w-2xl mb-10">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-deep">
                Practitioner Profiles
              </h2>
              <p className="text-sm text-muted mt-2">
                Approved practitioner names, credentials, and biographies are maintained inside Clinic Settings.
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {publicClinic.doctors.map((docItem, idx) => (
                <article
                  key={`${docItem.name}-${idx}`}
                  className="bg-canvas border border-border-hairline rounded-xl p-6 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="w-12 h-12 rounded-lg bg-soft text-deep font-display font-bold text-lg flex items-center justify-center mb-4">
                      {docItem.name
                        .replace(/^Dr\.?\s*/i, '')
                        .split(' ')
                        .slice(0, 2)
                        .map((part) => part[0] || '')
                        .join('')
                        .toUpperCase() || 'HR'}
                    </div>
                    <h3 className="font-display text-lg font-semibold text-ink">{docItem.name}</h3>
                    <p className="text-xs text-primary font-medium mt-1">{docItem.designation}</p>
                    <p className="text-xs text-muted mt-1">{docItem.credentials}</p>
                    <p className="text-sm text-ink/85 mt-4 leading-relaxed">{docItem.bio}</p>
                  </div>
                  <div className="pt-4 border-t border-border-hairline text-xs text-muted">
                    Availability: <span className="text-ink font-medium">{docItem.availability}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Weekly Schedule & Patient Portal Guidance */}
        <section id="schedule" className="max-w-6xl mx-auto px-5 sm:px-8 py-16">
          <div className="grid lg:grid-cols-12 gap-10">
            <div className="lg:col-span-7">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-deep mb-2">
                Weekly Clinic Schedule
              </h2>
              <p className="text-sm text-muted mb-6">
                Confirm holiday timings with reception before travelling.
              </p>

              <div className="bg-surface border border-border-hairline rounded-xl overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                      <th className="px-5 py-3">Day</th>
                      <th className="px-5 py-3">Consultation Hours</th>
                      <th className="px-5 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {publicClinic.weeklySchedule.map((row) => (
                      <tr key={row.day}>
                        <td className="px-5 py-3.5 font-medium text-ink">{row.day}</td>
                        <td className="px-5 py-3.5 text-muted tabular-nums">{row.hours}</td>
                        <td className="px-5 py-3.5 text-right text-xs font-medium">
                          {row.status === 'open' && <span className="text-emerald-700 dark:text-emerald-400">Open</span>}
                          {row.status === 'appointment' && <span className="text-primary">By Appointment</span>}
                          {row.status === 'closed' && <span className="text-muted">Closed</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div id="portal" className="lg:col-span-5 flex flex-col justify-start">
              <div className="bg-surface border border-border-hairline rounded-xl p-7 h-full flex flex-col justify-between gap-6">
                <div>
                  <div className="w-10 h-10 rounded-lg bg-soft text-deep flex items-center justify-center mb-4">
                    <QrCode className="w-5 h-5" />
                  </div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-deep mb-3">
                    Patient Portal &amp; QR Access
                  </h2>
                  <p className="text-sm text-muted leading-relaxed">
                    {publicClinic.portalGuidance}
                  </p>

                  <div className="mt-5 pt-5 border-t border-border-hairline space-y-2.5 text-xs text-muted">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>No patient files are indexed or reachable via public search or guessed IDs.</span>
                    </div>
                    <div className="flex items-start gap-2">
                      <Calendar className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <span>Issued access links store only cryptographic hashes, expiry dates, and revocation flags.</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPortalModalOpen(true)}
                  className={btnSecondary + ' w-full'}
                >
                  How QR Visit Cards Work
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Appointment Request & Contact */}
        <section id="contact" className="bg-surface border-t border-border-hairline py-16">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 grid lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-deep mb-3">
                Request an Appointment
              </h2>
              <p className="text-sm text-muted leading-relaxed mb-6">
                Submit a callback or appointment request directly to clinic reception. Do not include sensitive emergency details in this public form.
              </p>

              <div className="space-y-4 text-sm">
                <div className="pt-4 border-t border-border-hairline">
                  <p className="text-xs font-medium text-muted">Clinic Address</p>
                  <p className="text-ink mt-1">{publicClinic.address}</p>
                </div>
                <div className="pt-4 border-t border-border-hairline">
                  <p className="text-xs font-medium text-muted">Reception Phone</p>
                  <p className="text-ink mt-1 tabular-nums">{publicClinic.phone}</p>
                </div>
                <div className="pt-4 border-t border-border-hairline">
                  <p className="text-xs font-medium text-muted">Emergency Notice</p>
                  <p className="text-muted text-xs mt-1 leading-relaxed">
                    This clinic uses a scheduled consultation and OPD queue workflow. For urgent life-threatening conditions, contact local emergency medical services.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              {submittedRef ? (
                <div className="bg-canvas border border-border-hairline rounded-xl p-8 text-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto mb-3" />
                  <h3 className="text-lg font-semibold text-ink">Request Submitted</h3>
                  <p className="text-sm text-muted mt-2 max-w-md mx-auto">
                    Your appointment request has been recorded for reception review. Reference:{' '}
                    <span className="font-mono text-ink font-medium">{submittedRef}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubmittedRef(null)}
                    className={btnSecondary + ' mt-6'}
                  >
                    Submit Another Request
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="bg-canvas border border-border-hairline rounded-xl p-7 space-y-5">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <FormField label="Full Name" required>
                      <input
                        type="text"
                        required
                        maxLength={100}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Enter your full name"
                        className={inputClass}
                      />
                    </FormField>
                    <FormField label="Phone Number" required>
                      <input
                        type="tel"
                        required
                        maxLength={40}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="e.g. 0300-1234567"
                        className={inputClass}
                      />
                    </FormField>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <FormField label="Preferred Day">
                      <select
                        value={preferredDay}
                        onChange={(e) => setPreferredDay(e.target.value)}
                        className={inputClass}
                      >
                        {publicClinic.weeklySchedule.filter((s) => s.status !== 'closed').map((s) => (
                          <option key={s.day} value={s.day}>{s.day}</option>
                        ))}
                      </select>
                    </FormField>
                    <FormField label="Preferred Session">
                      <select
                        value={preferredTime}
                        onChange={(e) => setPreferredTime(e.target.value)}
                        className={inputClass}
                      >
                        <option value="Morning">Morning</option>
                        <option value="Afternoon">Afternoon</option>
                        <option value="Evening">Evening</option>
                      </select>
                    </FormField>
                  </div>

                  <FormField label="Brief Reason for Visit" hint="Optional. Please avoid sharing sensitive medical files here.">
                    <textarea
                      rows={3}
                      maxLength={400}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="New consultation, chronic follow-up, or general enquiry"
                      className={inputClass}
                    />
                  </FormField>

                  {formError && (
                    <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>
                  )}

                  <div className="flex items-center justify-between gap-4 pt-1">
                    <p className="text-xs text-muted">
                      Requests are reviewed by reception during clinic hours.
                    </p>
                    <button type="submit" disabled={submitting} className={btnPrimary}>
                      {submitting ? 'Submitting...' : 'Send Request'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-canvas border-t border-border-hairline py-10">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 space-y-6">
          <div className="grid md:grid-cols-2 gap-8 text-xs text-muted leading-relaxed">
            <div>
              <p className="font-semibold text-ink mb-1">Medical Disclaimer</p>
              <p>{publicClinic.disclaimer}</p>
            </div>
            <div>
              <p className="font-semibold text-ink mb-1">Privacy Notice</p>
              <p>{publicClinic.privacyNotice}</p>
            </div>
          </div>

          <div className="pt-6 border-t border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-muted">
            <p className="font-medium text-ink">
              &copy; {new Date().getFullYear()} {publicClinic.clinicName || 'DR. Bilal Rao'}
            </p>
            <div className="flex flex-wrap items-center gap-5">
              <a href="#doctors" className="hover:text-ink">Doctors</a>
              <a href="#schedule" className="hover:text-ink">Schedule</a>
              <a href="#contact" className="hover:text-ink">Contact</a>
              <Link to="/login/doctor" className="font-medium text-deep hover:underline">Doctor Login</Link>
              <Link to="/login/staff" className="font-medium text-primary hover:underline">Staff Login</Link>
            </div>
          </div>
        </div>
      </footer>

      <Modal
        open={portalModalOpen}
        onClose={() => setPortalModalOpen(false)}
        title="Patient Portal & QR Access"
        subtitle="Privacy-first guidance for patients"
      >
        <div className="space-y-4 text-sm text-muted leading-relaxed">
          <p>
            To protect medical confidentiality, {publicClinic.clinicName} does not allow looking up patient records using public phone numbers, names, or guessable URLs.
          </p>
          <p>
            When the clinic enables scoped digital summaries, clinicians generate an expiring, revocable link token hashed on the server. Only patients holding the printed or messaged card issued during a visit can request verification from reception.
          </p>
          <p className="text-ink font-medium">
            Need a copy of a past prescription or follow-up reminder? Please contact reception using the phone details listed on this page.
          </p>
        </div>
      </Modal>
    </div>
  );
}

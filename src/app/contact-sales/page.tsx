"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  PLANS,
  PLAN_ORDER,
  formatInr,
  priceForCycle,
  type BillingCycle,
  type PlanId,
} from "@/lib/billing/plans";

const SALES_EMAIL = "pallavikumari2000mdb@gmail.com";

export default function ContactSalesPage() {
  const [selectedPlan, setSelectedPlan] = useState<PlanId>("pro");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [firm, setFirm] = useState("");
  const [notes, setNotes] = useState("");
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const planParam = params.get("plan") as PlanId | null;
    const cycleParam = params.get("cycle") as BillingCycle | null;
    if (planParam && planParam in PLANS && planParam !== "free") {
      setSelectedPlan(planParam);
    }
    if (cycleParam === "monthly" || cycleParam === "yearly") {
      setCycle(cycleParam);
    }
  }, []);

  const plan = PLANS[selectedPlan];
  const priceText = useMemo(() => {
    if (plan.pricePaiseMonthly === 0) return "₹0";
    return `${formatInr(priceForCycle(selectedPlan, cycle))}/${cycle === "yearly" ? "year" : "month"}`;
  }, [plan.pricePaiseMonthly, selectedPlan, cycle]);

  const mailtoHref = useMemo(() => {
    const subject = `EquiGen ${plan.name} (${cycle === "yearly" ? "Yearly" : "Monthly"}) Subscription Inquiry`;
    const bodyLines = [
      "Hi EquiGen Sales Team,",
      "",
      `I would like to subscribe to the EquiGen ${plan.name} plan (${priceText}).`,
      "",
      name ? `Name: ${name}` : null,
      email ? `Work Email: ${email}` : null,
      firm ? `Organization / Firm: ${firm}` : null,
      `Plan: ${plan.name} (${cycle})`,
      notes ? `Notes: ${notes}` : null,
      "",
      "Please share onboarding and activation details.",
    ].filter((line): line is string => line !== null);

    return `mailto:${SALES_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
  }, [plan.name, cycle, priceText, name, email, firm, notes]);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SALES_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      // Clipboard API may be blocked in headless/restricted browsers; mailto remains active.
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    window.location.href = mailtoHref;
  };

  const paidPlans = PLAN_ORDER.filter((id) => id !== "free");

  return (
    <div className="auth-theme relative min-h-screen w-full flex flex-col bg-[#F6F4EE] text-[#1A1917] antialiased font-sans">
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(#D8D4C9_1px,transparent_1px)] [background-size:26px_26px] opacity-[0.35]" />
        <div className="absolute w-[520px] h-[520px] rounded-full bg-amber-300/25 blur-[130px] -top-40 -left-28" />
        <div className="absolute w-[560px] h-[560px] rounded-full bg-emerald-200/30 blur-[140px] -bottom-48 -right-32" />
      </div>

      {/* Header */}
      <header className="relative z-10 h-[68px] w-full bg-white border-b border-[#E3DFD5] px-5 sm:px-6 flex items-center justify-between shrink-0 shadow-2xs">
        <Link href="/" className="flex items-center gap-3 group" aria-label="Back to EquiGen">
          <div className="w-9 h-9 rounded-xl bg-[#1A1917] flex items-center justify-center shadow-xs">
            <BarChart3 className="w-5 h-5 text-white stroke-[2.5]" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-base font-extrabold tracking-tight text-[#1A1917]">EquiGen</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1EFEA] text-[#7A7569] border border-[#E3DFD5] tracking-wider uppercase">
              Pro
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/billing"
            className="h-9 px-3.5 flex items-center gap-1.5 bg-white border border-[#E0DCD3] rounded-xl text-[11px] font-bold text-[#1A1917] hover:bg-[#FAF8F5] transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Plans</span>
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex-1 w-full flex flex-col items-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-4xl">
          <div className="text-center mb-8 animate-fadeIn">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-[#E3DFD5] rounded-full text-[10px] font-bold uppercase tracking-wider text-[#6E695E] shadow-2xs mb-3">
              <Sparkles className="w-3 h-3 text-amber-600" />
              Sales-Assisted Onboarding
            </span>
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-[#1A1917]">
              Contact <span className="text-amber-600">Sales</span>
            </h1>
            <p className="text-xs md:text-sm text-[#7A7569] mt-2 font-medium max-w-xl mx-auto leading-relaxed">
              Self-serve online payments are currently onboarding via our sales desk. Reach out
              directly to activate your workspace, seats, and enterprise invoicing.
            </p>
          </div>

          <div className="grid md:grid-cols-[1fr_1.2fr] gap-6 items-start">
            {/* Direct Sales Contact Card */}
            <section className="bg-white border border-[#E3DFD5] rounded-3xl p-6 sm:p-7 shadow-xs space-y-5">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#1A1917] text-white text-[10px] font-bold rounded-full uppercase tracking-wider">
                  <Mail className="w-3 h-3 text-amber-400" />
                  Direct Sales Email
                </span>
                <h2 className="text-lg font-extrabold text-[#1A1917] mt-3">
                  Speak directly with our team
                </h2>
                <p className="text-xs text-[#7A7569] mt-1 leading-relaxed">
                  Email us with your firm name and preferred plan. We provision organization seats
                  and custom billing within 24 hours.
                </p>
              </div>

              <div className="p-3.5 bg-[#FAF8F5] border border-[#E3DFD5] rounded-2xl space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C877D]">
                  Sales &amp; Licensing Desk
                </div>
                <div className="flex items-center justify-between gap-2">
                  <a
                    href={`mailto:${SALES_EMAIL}`}
                    className="text-xs sm:text-sm font-bold text-[#1A1917] hover:underline break-all"
                    data-testid="contact-sales-email"
                  >
                    {SALES_EMAIL}
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#DDD9CE] hover:border-[#1A1917] rounded-lg text-[11px] font-bold text-[#1A1917] cursor-pointer transition-all"
                  >
                    {copiedEmail ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-[#7A7569]" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#1A1917]">{plan.name} Plan</span>
                  <span className="text-xs font-extrabold text-amber-800">{priceText}</span>
                </div>
                <p className="text-[11px] text-[#5A554E] leading-snug">{plan.tagline}</p>
                <div className="pt-1 flex items-center gap-1.5 text-[10px] font-semibold text-emerald-800">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Includes SEBI RA audit trail, live Excel Copilot &amp; priority support</span>
                </div>
              </div>

              <a
                href={mailtoHref}
                className="h-11 w-full flex items-center justify-center gap-2 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-xl shadow-xs transition-all"
              >
                <Mail className="w-3.5 h-3.5 text-amber-400" />
                <span>Email {SALES_EMAIL}</span>
              </a>
            </section>

            {/* Quick Plan Request Form */}
            <section className="bg-white border border-[#E3DFD5] rounded-3xl p-6 sm:p-7 shadow-xs">
              <h2 className="text-lg font-extrabold text-[#1A1917] mb-1">
                Request Subscription Activation
              </h2>
              <p className="text-xs text-[#7A7569] mb-5">
                Pre-fills your inquiry and opens your mail client to{" "}
                <span className="font-semibold text-[#1A1917]">{SALES_EMAIL}</span>.
              </p>

              {submitted && (
                <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-medium flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-px" />
                  <span>
                    Email draft prepared for <strong>{SALES_EMAIL}</strong>. If your mail app did
                    not open automatically, click &ldquo;Email {SALES_EMAIL}&rdquo; or copy the
                    address on the left.
                  </span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#5A554E] mb-1">
                      Your Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Pallavi Kumari"
                      className="w-full h-10 px-3 text-xs bg-[#FAF8F5] border border-[#DDD9CE] rounded-xl focus:outline-none focus:border-[#1A1917]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#5A554E] mb-1">
                      Work Email
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="analyst@firm.com"
                      className="w-full h-10 px-3 text-xs bg-[#FAF8F5] border border-[#DDD9CE] rounded-xl focus:outline-none focus:border-[#1A1917]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#5A554E] mb-1">
                    Firm / Organization
                  </label>
                  <div className="relative">
                    <Building2 className="w-3.5 h-3.5 text-[#8C877D] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={firm}
                      onChange={(e) => setFirm(e.target.value)}
                      placeholder="EquiGen Institutional Desk"
                      className="w-full h-10 pl-8 pr-3 text-xs bg-[#FAF8F5] border border-[#DDD9CE] rounded-xl focus:outline-none focus:border-[#1A1917]"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#5A554E] mb-1">
                      Select Plan
                    </label>
                    <select
                      value={selectedPlan}
                      onChange={(e) => setSelectedPlan(e.target.value as PlanId)}
                      className="w-full h-10 px-3 text-xs font-semibold bg-[#FAF8F5] border border-[#DDD9CE] rounded-xl focus:outline-none focus:border-[#1A1917]"
                    >
                      {paidPlans.map((id) => (
                        <option key={id} value={id}>
                          {PLANS[id].name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#5A554E] mb-1">
                      Billing Cycle
                    </label>
                    <select
                      value={cycle}
                      onChange={(e) => setCycle(e.target.value as BillingCycle)}
                      className="w-full h-10 px-3 text-xs font-semibold bg-[#FAF8F5] border border-[#DDD9CE] rounded-xl focus:outline-none focus:border-[#1A1917]"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly (2 months free)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#5A554E] mb-1">
                    Seat Count &amp; Requirements
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Number of analyst seats, GST invoice details, or custom onboarding needs..."
                    className="w-full p-3 text-xs bg-[#FAF8F5] border border-[#DDD9CE] rounded-xl focus:outline-none focus:border-[#1A1917] resize-none"
                  />
                </div>

                <button
                  type="submit"
                  className="h-11 w-full flex items-center justify-center gap-2 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-amber-400" />
                  <span>Send Subscription Request</span>
                </button>
              </form>
            </section>
          </div>
        </div>
      </main>

      <footer className="relative z-10 w-full px-4 py-4 text-center text-[10px] text-[#9C978B] font-medium border-t border-[#E3DFD5]">
        EquiGen Research Terminal · Sales Desk: {SALES_EMAIL}
      </footer>
    </div>
  );
}


import Link from "next/link";
import { EquiGenLogo } from "@/components/EquiGenLogo";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Fingerprint,
  GitBranch,
  Key,
  Laptop,
  LineChart,
  Lock,
  Monitor,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import PlanGrid from "@/components/billing/PlanGrid";
import MarketingFooter from "@/components/MarketingFooter";

const CAPABILITIES = [
  {
    icon: Bot,
    badge: "6-Milestone DAG",
    title: "Analyst-in-the-Loop Swarm",
    body: "Autonomous pipeline ingests BSE/NSE filings, runs peer benchmarks, and drafts initiation notes — while you steer WACC, pause, or override any milestone.",
  },
  {
    icon: LineChart,
    badge: "Δ = ₹0.00 Tie-Out",
    title: "Deterministic 3-Statement & SOTP",
    body: "P&L, Balance Sheet, Cash Flow, and Working Capital schedules computed in deterministic code — zero LLM arithmetic hallucination.",
  },
  {
    icon: FileSpreadsheet,
    badge: "160+ Live Formulas",
    title: "Native .xlsx Workspace & Diffs",
    body: "Create, open, edit, and save real .xlsx workbooks with active =SUM() / =NPV() formulas, cell-level AI diff cards, and one-click rollback.",
  },
  {
    icon: FileCheck2,
    badge: "Fail-Closed Forensics",
    title: "Forensic Quality & Health Audit",
    body: "Computes Altman Z-Score, CFO/PAT accruals, and governance checks. Missing filing data is flagged strictly as not_assessed.",
  },
  {
    icon: Fingerprint,
    badge: "SHA-256 + 17 MCP Tools",
    title: "Cryptographic 5W Audit Ledger",
    body: "Every cell edit and version sign-off is hash-chained with Who, What, Why, When, Where provenance — and exposed to Claude/Cursor via /api/mcp.",
  },
  {
    icon: ShieldCheck,
    badge: "Exchange Disclosures",
    title: "Real-Time Critical Alerts",
    body: "Monitors coverage tickers for auditor resignations, rating changes, promoter pledges, and quarterly results with zero-fabrication rules.",
  },
];

const LLM_BADGES = [
  { name: "Groq LPU", tag: "Llama 3.3 · Vision OCR" },
  { name: "OpenAI", tag: "GPT-4o · o3-mini" },
  { name: "Anthropic", tag: "Claude 3.7 / 3.5 Sonnet" },
  { name: "Google Gemini", tag: "Gemini 2.5 Pro · 1M ctx" },
  { name: "OpenRouter", tag: "100+ Cloud Models" },
  { name: "Ollama / vLLM", tag: "100% Air-Gapped Local" },
];

const DATASET_BADGES = [
  { name: "Official Exchange & Gov", tag: "BSE · NSE · EDGAR (Built-in)" },
  { name: "Financial Datasets API", tag: "Structured Statements" },
  { name: "Financial Modeling Prep", tag: "Global Fundamentals" },
  { name: "TwelveData", tag: "Real-Time & Historical" },
  { name: "Alpha Vantage", tag: "Equities & Time Series" },
  { name: "Zerodha Kite Connect", tag: "Live NSE/BSE Ticks" },
];

const TRUST_POINTS = [
  { icon: ShieldCheck, label: "Analyst sign-off required before publishing" },
  { icon: Lock, label: "AES-256-GCM encrypted BYOK vault" },
  { icon: FileCheck2, label: "SHA-256 hash-chained audit trail" },
];

const WIN_DOWNLOAD_URL = "/api/download/desktop?platform=win";
const MAC_DOWNLOAD_URL = "/api/download/desktop?platform=mac";

export default function Landing() {
  return (
    <div className="relative min-h-screen w-full flex flex-col bg-[#F6F4EE] text-[#1A1917] font-sans overflow-x-hidden">
      {/* Subtle Ambient Editorial Backdrop */}
      <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(#D8D4C9_1px,transparent_1px)] [background-size:26px_26px] opacity-[0.35]" />
        <div className="absolute w-[560px] h-[560px] rounded-full bg-amber-300/20 blur-[140px] -top-44 -left-32 animate-floatSlow" />
        <div className="absolute w-[620px] h-[620px] rounded-full bg-emerald-200/25 blur-[150px] -bottom-48 -right-32 animate-floatSlow" />
      </div>

      {/* ── Sticky Glassmorphic Command Navbar ────────────────────────────── */}
      <header className="sticky top-0 z-30 h-[68px] w-full bg-white/85 backdrop-blur-md border-b border-[#E3DFD5] px-5 sm:px-8 flex items-center justify-between shrink-0 shadow-2xs">
        <Link href="/" className="flex items-center gap-3 hover:opacity-90 transition-opacity">
          <EquiGenLogo className="w-9 h-9 rounded-xl shadow-xs" size={36} />
          <div className="flex items-center gap-1.5">
            <span className="text-base font-extrabold tracking-tight text-[#1A1917]">EquiGen</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F1EFEA] text-[#7A7569] border border-[#E3DFD5] tracking-wider uppercase">
              Pro
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-6 text-xs font-bold text-[#59554A]">
          <a href="#capabilities" className="hover:text-[#1A1917] transition-colors">
            Capabilities
          </a>
          <a href="#desktop-app" className="hover:text-[#1A1917] transition-colors flex items-center gap-1">
            <Laptop className="w-3.5 h-3.5 text-emerald-600" />
            <span>Desktop App</span>
          </a>
          <a href="#byok" className="hover:text-[#1A1917] transition-colors">
            BYOK &amp; Models
          </a>
          <a href="#how-it-works" className="hover:text-[#1A1917] transition-colors">
            Workflow
          </a>
          <a href="#pricing" className="hover:text-[#1A1917] transition-colors">
            Pricing
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/signin"
            className="h-9 px-3.5 flex items-center bg-white border border-[#E0DCD3] rounded-xl text-[11px] font-bold text-[#1A1917] hover:bg-[#FAF8F5] hover:border-[#D5D0C3] transition-all duration-200"
          >
            Sign In
          </Link>
          <Link
            href="/signup"
            className="h-9 px-3.5 flex items-center gap-1.5 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-[11px] font-bold rounded-xl shadow-xs hover:shadow-sm transition-all duration-200 active:scale-[0.98]"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Get Started</span>
            <span className="sm:hidden">Start</span>
          </Link>
        </div>
      </header>

      {/* ── Main Content ──────────────────────────────────────────────────── */}
      <main className="relative z-10 flex-1 w-full flex flex-col items-center px-4 sm:px-6 pt-10 pb-16">
        <div className="w-full max-w-6xl space-y-20">
          {/* ── 1. HERO + ANIMATED WORKSPACE PREVIEW ──────────────────────── */}
          <section id="about" className="pt-4 sm:pt-8 scroll-mt-24">
            <div className="text-center animate-fadeIn">
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-white border border-[#E3DFD5] rounded-full text-[10px] font-bold uppercase tracking-wider text-[#6E695E] shadow-2xs mb-5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Web Cloud &amp; 100% Local Desktop App
              </span>

              <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight text-[#1A1917] leading-[1.06] max-w-4xl mx-auto">
                Institutional equity research &amp;{" "}
                <span className="text-amber-600">tied-out 3-statement models</span> in hours
              </h1>

              <p className="text-sm md:text-base text-[#59554A] mt-4 font-medium max-w-2xl mx-auto leading-relaxed">
                EquiGen pairs analysts with deterministic financial modeling, live-formula Excel workbooks,
                and a 6-milestone AI research swarm — available on Web or as a completely local Desktop app with BYOK.
              </p>

              {/* Primary CTAs */}
              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
                <Link
                  href="/signup"
                  className="group w-full sm:w-auto h-12 px-7 flex items-center justify-center gap-2 bg-[#1A1917] hover:bg-[#2C2A26] text-white text-xs font-bold rounded-2xl shadow-sm hover:shadow-md transition-all duration-200 active:scale-[0.98]"
                >
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>Launch Web Workspace</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </Link>

                <a
                  href="#desktop-app"
                  className="group w-full sm:w-auto h-12 px-7 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-2xl shadow-sm hover:shadow-md transition-all duration-200 active:scale-[0.98]"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Desktop App</span>
                </a>

                <Link
                  href="/signin"
                  className="group w-full sm:w-auto h-12 px-6 flex items-center justify-center gap-2 bg-white border border-[#E0DCD3] hover:bg-[#FAF8F5] text-[#1A1917] text-xs font-bold rounded-2xl shadow-xs transition-all duration-200"
                >
                  <span>Sign In / Demo</span>
                </Link>
              </div>

              <p className="mt-3.5 text-[11px] text-[#8C877D] font-medium">
                No card required · Windows &amp; macOS local desktop · Bring Your Own LLM &amp; Financial Dataset Keys
              </p>
            </div>

            {/* Animated Interactive Product Preview */}
            <div className="mt-10 bg-white border border-[#E3DFD5] rounded-3xl shadow-lg overflow-hidden animate-fadeIn">
              {/* Mock Browser / Desktop Chrome */}
              <div className="px-4 py-2.5 bg-[#FAF8F5] border-b border-[#E3DFD5] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
                  <span className="ml-2 text-[11px] font-mono font-bold text-[#7A7569]">
                    RELIANCE_Model_v3.xlsx · Workspace
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Live Tie-Out: Δ = ₹0.00
                  </span>
                </div>
              </div>

              {/* Animated Split Preview */}
              <div className="grid md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#E3DFD5]">
                {/* Left: 6-Milestone Swarm Pipeline */}
                <div className="md:col-span-5 p-5 bg-[#FAF8F5]/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#7A7569]">
                      6-Milestone Orchestration Swarm
                    </span>
                    <span className="text-[10px] font-mono font-bold text-emerald-700">6/6 Active</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#E8E4DA] rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-emerald-500 to-amber-500 rounded-full animate-progressSweep" />
                  </div>
                  <div className="space-y-2 pt-1">
                    {[
                      { label: "01 · Fetch Exchange Filings", status: "Done", tone: "emerald" },
                      { label: "02 · Extract Financials & Forensics", status: "Done", tone: "emerald" },
                      { label: "03 · Build 3-Statement + SOTP DCF", status: "Done", tone: "emerald" },
                      { label: "04 · Peer Benchmark & Multiples", status: "Done", tone: "emerald" },
                      { label: "05 · Synthesise Grounded Draft", status: "Live", tone: "amber" },
                      { label: "06 · SEBI Disclosure Audit Gate", status: "Ready", tone: "slate" },
                    ].map((step) => (
                      <div
                        key={step.label}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-[#E3DFD5] text-[11px]"
                      >
                        <span className="font-semibold text-[#1A1917]">{step.label}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            step.tone === "emerald"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : step.tone === "amber"
                              ? "bg-amber-50 text-amber-700 border border-amber-200 animate-pulse"
                              : "bg-[#F4F1EA] text-[#7A7569] border border-[#E3DFD5]"
                          }`}
                        >
                          {step.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right: Deterministic Grid & Cell Diff Preview */}
                <div className="md:col-span-7 p-5 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#7A7569]">
                      Live Excel Grid · Formulas &amp; AI Diff Review
                    </span>
                    <span className="text-[10px] font-mono text-[#7A7569]">SHA-256 Verified</span>
                  </div>

                  <div className="rounded-xl border border-[#E3DFD5] overflow-hidden text-xs font-mono">
                    <div className="grid grid-cols-4 bg-[#F4F1EA] border-b border-[#E3DFD5] px-3 py-2 text-[10px] font-bold text-[#59554A] uppercase">
                      <span className="col-span-2">Metric / Formula</span>
                      <span className="text-right">TTM Base</span>
                      <span className="text-right">FY27E</span>
                    </div>
                    {[
                      { name: "Revenue from Operations", base: "₹11,99,033 Cr", fwd: "=B2*(1+B$2)" },
                      { name: "EBITDA Margin %", base: "15.6%", fwd: "18.0% (+240bps)" },
                      { name: "Free Cash Flow (FCF)", base: "=B3*0.78-B4", fwd: "₹1,24,918 Cr" },
                      { name: "Balance Sheet Check (Δ)", base: "₹0.00", fwd: "₹0.00" },
                    ].map((row, idx) => (
                      <div
                        key={row.name}
                        className={`grid grid-cols-4 px-3 py-2.5 border-b last:border-b-0 border-[#F0EDE6] items-center ${
                          idx === 1 ? "bg-amber-50/50" : idx === 3 ? "bg-emerald-50/40" : ""
                        }`}
                      >
                        <span className="col-span-2 font-sans font-semibold text-[#1A1917] text-[11px]">
                          {row.name}
                        </span>
                        <span className="text-right text-[11px] text-[#59554A]">{row.base}</span>
                        <span className="text-right text-[11px] font-bold text-emerald-700">{row.fwd}</span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 pt-1">
                    <div className="p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5]">
                      <div className="text-[10px] text-[#7A7569] font-bold uppercase">Base Target</div>
                      <div className="text-sm font-black font-mono text-[#1A1917]">₹1,078 / sh</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200">
                      <div className="text-[10px] text-emerald-800 font-bold uppercase">Bull Case</div>
                      <div className="text-sm font-black font-mono text-emerald-700">₹1,332 / sh</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-50/60 border border-rose-200">
                      <div className="text-[10px] text-rose-800 font-bold uppercase">Bear Case</div>
                      <div className="text-sm font-black font-mono text-rose-700">₹797 / sh</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── 2. CAPABILITIES BENTO GRID ────────────────────────────────── */}
          <section id="capabilities" className="scroll-mt-24">
            <div className="text-center mb-8">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-[#E3DFD5] rounded-full text-[10px] font-bold uppercase tracking-wider text-[#6E695E] shadow-2xs mb-3">
                Core Architecture
              </span>
              <h2 className="text-2xl md:text-4xl font-extrabold tracking-tight text-[#1A1917]">
                Built for serious equity desks, <span className="text-amber-600">not generic chat</span>
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {CAPABILITIES.map((item) => (
                <div
                  key={item.title}
                  className="group bg-white border border-[#E3DFD5] rounded-3xl p-6 shadow-xs hover:border-[#1A1917]/30 hover:-translate-y-0.5 hover:shadow-md transition-all duration-300"
                >
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-10 h-10 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5] text-[#1A1917] group-hover:bg-[#1A1917] group-hover:text-amber-400 flex items-center justify-center transition-colors">
                      <item.icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#F4F1EA] text-[#59554A] border border-[#E3DFD5]">
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="text-sm font-extrabold text-[#1A1917] mb-1.5">{item.title}</h3>
                  <p className="text-xs text-[#59554A] leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* ── 3. DESKTOP APP DOWNLOAD SECTION ───────────────────────────── */}
          <section
            id="desktop-app"
            className="scroll-mt-24 bg-[#121110] text-white rounded-3xl border border-[#262420] p-6 sm:p-10 shadow-xl relative overflow-hidden"
          >
            <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-emerald-500/15 blur-[90px] pointer-events-none" />
            <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-amber-500/15 blur-[90px] pointer-events-none" />

            <div className="relative z-10 grid lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  <Laptop className="w-3.5 h-3.5" />
                  <span>EquiGen Desktop · 100% Local Execution</span>
                </div>

                <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                  Same exact UI. <span className="text-emerald-400">Zero cloud lock-in.</span>
                </h2>

                <p className="text-xs sm:text-sm text-[#C9C4B8] leading-relaxed max-w-xl">
                  Run EquiGen natively on Windows or macOS with an embedded local PostgreSQL engine (PGlite),
                  OS keychain-sealed BYOK keys, and direct Create / Open / Save for real <code className="text-amber-300">.xlsx</code> files on your hard drive.
                </p>

                <div className="grid sm:grid-cols-2 gap-3 pt-1">
                  {[
                    "Embedded PGlite DB in OS userData",
                    "Native Create / Open / Save .xlsx on disk",
                    "OS Keychain + AES-256-GCM BYOK Vault",
                    "Works with local Ollama for air-gapped desks",
                  ].map((feat) => (
                    <div key={feat} className="flex items-center gap-2 text-xs text-[#E8E4DA]">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Download Cards */}
              <div className="lg:col-span-5 space-y-3">
                <a
                  href={WIN_DOWNLOAD_URL}
                  download
                  className="group flex items-center justify-between p-4 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/15 hover:border-emerald-400/60 transition-all"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center">
                      <Monitor className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-white">Download for Windows</div>
                      <div className="text-[11px] text-[#9C978B]">Windows 10 / 11 (x64 · .exe Installer)</div>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-emerald-400 group-hover:translate-y-0.5 transition-transform" />
                </a>

                <a
                  href={MAC_DOWNLOAD_URL}
                  download
                  className="group flex items-center justify-between p-4 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/15 hover:border-amber-400/60 transition-all"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400 flex items-center justify-center">
                      <Laptop className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-white">Download for macOS</div>
                      <div className="text-[11px] text-[#9C978B]">Apple Silicon &amp; Intel (.dmg Universal)</div>
                    </div>
                  </div>
                  <Download className="w-4 h-4 text-amber-400 group-hover:translate-y-0.5 transition-transform" />
                </a>

                <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 flex items-center gap-3 text-[11px] text-[#9C978B]">
                  <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="font-mono truncate">
                    Self-build: <span className="text-white">pnpm desktop:win</span> / <span className="text-white">pnpm desktop:mac</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── 4. UNIFIED BYOK & DATA ARCHITECTURE ───────────────────────── */}
          <section id="byok" className="scroll-mt-24">
            <div className="text-center mb-8">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-[#E3DFD5] rounded-full text-[10px] font-bold uppercase tracking-wider text-[#6E695E] shadow-2xs mb-3">
                <Key className="w-3.5 h-3.5 text-emerald-600" />
                Bring Your Own Key (BYOK)
              </span>
              <h2 className="text-2xl md:text-4xl font-extrabold tracking-tight text-[#1A1917]">
                Your models. Your market data. <span className="text-amber-600">Zero markup.</span>
              </h2>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E3DFD5] rounded-3xl p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-[#1A1917]">Multi-Provider LLM Hub</h3>
                    <p className="text-[11px] text-[#7A7569]">Cloud frontier, ultra-fast Groq, or air-gapped Ollama</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {LLM_BADGES.map((b) => (
                    <div key={b.name} className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5]">
                      <div className="text-xs font-bold text-[#1A1917]">{b.name}</div>
                      <div className="text-[10px] text-[#7A7569] mt-0.5">{b.tag}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-[#E3DFD5] rounded-3xl p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                    <Database className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-[#1A1917]">Financial Dataset Gateway</h3>
                    <p className="text-[11px] text-[#7A7569]">Official statutory exchange feeds + licensed BYOK APIs</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {DATASET_BADGES.map((b) => (
                    <div key={b.name} className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E3DFD5]">
                      <div className="text-xs font-bold text-[#1A1917]">{b.name}</div>
                      <div className="text-[10px] text-[#7A7569] mt-0.5">{b.tag}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* ── 5. ONBOARDING STEPS ───────────────────────────────────────── */}
          <section
            id="how-it-works"
            className="bg-white border border-[#E3DFD5] rounded-3xl p-6 sm:p-8 shadow-xs scroll-mt-24"
          >
            <div className="flex items-center justify-between mb-6">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1A1917] text-white text-[10px] font-bold rounded-full uppercase tracking-wider">
                <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
                Workflow
              </span>
              <span className="text-xs font-semibold text-[#7A7569]">Three steps to your first initiation note</span>
            </div>

            <div className="grid sm:grid-cols-3 gap-6">
              {[
                {
                  step: "01",
                  title: "Set up Web or Desktop",
                  body: "Create your workspace, connect your LLM & Financial Dataset BYOK keys, and add coverage tickers.",
                },
                {
                  step: "02",
                  title: "Run & steer the Swarm",
                  body: "Launch the 6-milestone research DAG, attach annual report PDFs, and tune WACC or growth mid-flight.",
                },
                {
                  step: "03",
                  title: "Verify, edit & export",
                  body: "Review cell diffs, save real .xlsx workbooks to disk, inspect the 5W audit trail, and export PDF/DOCX.",
                },
              ].map((item) => (
                <div key={item.step} className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-2">
                  <div className="text-xs font-black font-mono text-amber-600">{item.step}</div>
                  <div className="text-sm font-extrabold text-[#1A1917]">{item.title}</div>
                  <p className="text-xs text-[#59554A] leading-relaxed">{item.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* ── 6. FREE BYOK / MCP & UPCOMING CLOUD PRICING ────────────────── */}
          <section id="pricing" className="scroll-mt-24 space-y-6">
            <div className="text-center mb-6">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 border border-emerald-200 rounded-full text-[10px] font-bold uppercase tracking-wider text-emerald-700 shadow-2xs mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Free Forever with BYOK &amp; MCP
              </span>
              <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[#1A1917]">
                Use EquiGen <span className="text-emerald-600">100% Free Today</span>
              </h2>
              <p className="text-xs text-[#7A7569] mt-2 font-medium max-w-xl mx-auto leading-relaxed">
                No credit card, no hosted LLM markup, and no mandatory paid data subscription. Bring your own LLM key
                (free Groq / local Ollama / OpenAI / Anthropic), connect Claude Desktop or Cursor via MCP, or run the local Desktop app.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-6 rounded-2xl bg-[#121110] text-[#F6F4EE] border border-[#262420] shadow-lg flex flex-col justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-bold uppercase tracking-wider mb-3">
                    Available Now · ₹0 / month
                  </div>
                  <h3 className="text-lg font-extrabold text-white">Free BYOK &amp; Local Desktop</h3>
                  <p className="text-xs text-[#B5B0A5] mt-1.5 leading-relaxed">
                    Full 3-statement DCF/SOTP models, live-formula Excel workbooks, local PGlite storage, and statutory BSE/NSE/Yahoo feeds—powered by your own keys.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link
                    href="/signup"
                    className="px-4 py-2 rounded-xl bg-white text-[#1A1917] text-xs font-extrabold hover:bg-[#FAF8F5] transition-colors"
                  >
                    Start Free on Web
                  </Link>
                  <a
                    href="#desktop-download"
                    className="px-4 py-2 rounded-xl bg-white/10 text-white border border-white/15 text-xs font-bold hover:bg-white/15 transition-colors"
                  >
                    Download Desktop App
                  </a>
                </div>
              </div>

              <div className="p-6 rounded-2xl bg-white border border-[#E3DFD5] shadow-xs flex flex-col justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold uppercase tracking-wider mb-3">
                    Zero LLM Keys Needed · 17 MCP Tools
                  </div>
                  <h3 className="text-lg font-extrabold text-[#1A1917]">Connect Claude Desktop, Cursor &amp; Windsurf</h3>
                  <p className="text-xs text-[#59554A] mt-1.5 leading-relaxed">
                    Already use Claude or Cursor? Connect EquiGen as an MCP server (<code className="font-mono text-[#1A1917]">/api/mcp</code>) so your existing AI client drives our deterministic valuation, Excel, and SEBI tools directly.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link
                    href="/docs/api"
                    className="px-4 py-2 rounded-xl bg-[#1A1917] text-white text-xs font-bold hover:bg-[#2E2C29] transition-colors"
                  >
                    View MCP Setup &amp; API Docs
                  </Link>
                </div>
              </div>
            </div>

            <div className="pt-4">
              <div className="text-center mb-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A7569]">
                  Upcoming Managed Cloud Tiers (Hosted LLM + Institutional Financial Datasets — Coming Soon)
                </span>
              </div>
              <PlanGrid mode="marketing" />
            </div>
          </section>

          {/* ── 7. TRUST STRIP & MVP DISCLAIMER ───────────────────────────── */}
          <div className="space-y-4">
            <div className="p-5 bg-[#121110] border border-[#262420] rounded-2xl shadow-sm flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
              <div className="flex items-center gap-2.5 sm:border-r sm:border-white/10 sm:pr-6">
                <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 text-amber-400 flex items-center justify-center shrink-0">
                  <Fingerprint className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white leading-tight">Enterprise-grade access</div>
                  <div className="text-[10px] text-[#8C877D] font-medium">Signed session tokens</div>
                </div>
              </div>

              {TRUST_POINTS.map((item) => (
                <div key={item.label} className="flex items-center gap-2 text-[11px] text-[#C9C4B8] font-medium">
                  <item.icon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{item.label}</span>
                </div>
              ))}
            </div>

            <div className="p-4 bg-[#FAF8F5] border border-[#E3DFD5] rounded-2xl text-center space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#1A1917]">
                ⚠️ Early MVP Notice &amp; Research Disclaimer
              </div>
              <p className="text-[10px] text-[#7A7569] leading-relaxed max-w-4xl mx-auto">
                EquiGen is an early-stage AI research drafting tool built by a one-person team. We are <strong>not</strong> SEBI-registered,
                and do not provide investment advice, trading recommendations, or statutory compliance guarantees.
                Public demos, sample reports, and valuation outputs are provided <strong>strictly for software demonstration and workflow evaluation</strong>.
                All data and outputs are drafts and require independent verification by a human analyst before any reliance or distribution.
              </p>
            </div>
          </div>
        </div>
      </main>

      <MarketingFooter />
    </div>
  );
}

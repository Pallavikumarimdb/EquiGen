"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  UserPlus,
  Shield,
  Palette,
  Key,
  Users,
  CheckCircle2,
  AlertCircle,
  Loader2,
  BarChart3,
  Building2,
  User,
  Save,
  Database,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  FINANCIAL_DATASET_PROVIDERS,
  LLM_PROVIDERS,
  type ByokProviderMeta,
} from "@/lib/byok/providers";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  sebiRegNo: string | null;
  createdAt: string;
}

interface OrgDetails {
  id: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
}

export default function OrganizationSettingsPage() {
  const [activeTab, setActiveTab] = useState<"team" | "branding" | "keys">(() => {
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "keys" || tab === "branding" || tab === "team") return tab;
    }
    return "team";
  });
  const [org, setOrg] = useState<OrgDetails | null>(null);
  const [users, setUsers] = useState<TeamMember[]>([]);
  const [currentUser, setCurrentUser] = useState<TeamMember | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Branding Form State
  const [orgName, setOrgName] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#1A1917");
  const [accentColor, setAccentColor] = useState("#10b981");

  // New User Form State
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState("analyst");
  const [newUserSebi, setNewUserSebi] = useState("");
  const [addingUser, setAddingUser] = useState(false);
  const [savingBranding, setSavingBranding] = useState(false);

  // Keys Config State (LLM + Financial Datasets BYOK)
  const [configuredKeys, setConfiguredKeys] = useState<Record<string, boolean>>({});
  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);

  useEffect(() => {
    fetchInitialData();
  }, []);

  const fetchInitialData = async () => {
    setLoading(true);
    setError("");
    try {
      // 1. Fetch Me details to confirm role
      const meRes = await fetch("/api/auth/me");
      if (!meRes.ok) {
        throw new Error("Failed to authenticate session.");
      }
      const meData = await meRes.json();
      setCurrentUser(meData.user);

      // 2. Fetch Organization and User details
      const orgRes = await fetch("/api/settings/org");
      if (!orgRes.ok) {
        throw new Error("Failed to fetch organization settings.");
      }
      const orgData = await orgRes.json();
      setOrg(orgData.org);
      setUsers(orgData.users || []);
      setOrgName(orgData.org?.name || "");
      setPrimaryColor(orgData.org?.primaryColor || "#1A1917");
      setAccentColor(orgData.org?.accentColor || "#10b981");

      // 3. Fetch API Key configurations (LLM + Financial Dataset BYOK)
      const keysRes = await fetch("/api/settings/keys?all=1");
      if (keysRes.ok) {
        const data = await keysRes.json();
        setConfiguredKeys(data.configured || {});
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSavingBranding(true);
    try {
      const res = await fetch("/api/settings/org", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "updateBranding",
          name: orgName,
          primaryColor,
          accentColor,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to update branding.");

      setOrg(data.org);
      setSuccess("Organization branding settings updated successfully.");
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingBranding(false);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setAddingUser(true);
    try {
      const res = await fetch("/api/settings/org", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "addUser",
          name: newUserName,
          email: newUserEmail,
          password: newUserPassword,
          role: newUserRole,
          sebiRegNo: newUserRole === "reviewer" ? newUserSebi : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to add user.");

      // Refresh user list
      setUsers([...users, data.user]);
      setSuccess(`Team member ${newUserName} added successfully.`);
      setTimeout(() => setSuccess(""), 4000);

      // Reset form
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPassword("");
      setNewUserRole("analyst");
      setNewUserSebi("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddingUser(false);
    }
  };

  const handleSaveKey = async (provider: string, key: string) => {
    setError("");
    setSuccess("");
    setSavingKey(provider);
    try {
      const res = await fetch("/api/settings/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: key }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to save key.");

      setConfiguredKeys((prev) => ({ ...prev, [provider]: !!key.trim() }));
      setKeyInputs((prev) => ({ ...prev, [provider]: "" }));

      setSuccess(
        key.trim()
          ? `${provider.toUpperCase()} API key updated securely.`
          : `${provider.toUpperCase()} API key removed.`,
      );
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingKey(null);
    }
  };

  const handleVerifyKey = async (provider: string) => {
    setError("");
    setSuccess("");
    setVerifyingKey(provider);
    try {
      const res = await fetch("/api/settings/keys/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          apiKey: keyInputs[provider] || "",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.message || "Verification failed.");
      }
      setSuccess(data.message || `${provider.toUpperCase()} connection verified.`);
      setTimeout(() => setSuccess(""), 4000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setVerifyingKey(null);
    }
  };

  const renderByokProviderCard = (meta: ByokProviderMeta) => {
    const isConfigured = !!configuredKeys[meta.id];
    const inputVal = keyInputs[meta.id] || "";
    const isSaving = savingKey === meta.id;
    const isVerifying = verifyingKey === meta.id;

    return (
      <div
        key={meta.id}
        className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-3"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-bold text-[#1A1917] flex items-center gap-2">
            <span>{meta.label}</span>
            {isConfigured ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333]">
                Configured
              </span>
            ) : meta.optionalKey ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
                Built-in Default
              </span>
            ) : (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F1EFEA] border border-[#E3DFD5] text-[#7A7569]">
                Not Configured
              </span>
            )}
          </div>
          <span className="text-[10px] font-medium text-[#7A7569]">AES-256-GCM Encrypted</span>
        </div>

        <p className="text-xs text-[#59554A]">{meta.helperText}</p>

        <div className="flex gap-2 flex-wrap sm:flex-nowrap">
          <input
            type={meta.id === "ollama" ? "text" : "password"}
            placeholder={isConfigured ? "••••••••••••••••••••••••••••••••" : meta.placeholder}
            value={inputVal}
            onChange={(e) =>
              setKeyInputs((prev) => ({ ...prev, [meta.id]: e.target.value }))
            }
            className="flex-1 min-w-0 px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs font-mono text-[#1A1917] placeholder-[#9C978B] focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all"
          />
          <button
            type="button"
            onClick={() => handleVerifyKey(meta.id)}
            disabled={isVerifying || (!inputVal && !isConfigured && !meta.optionalKey)}
            className="px-3.5 py-2.5 bg-white hover:bg-[#F2EFE8] border border-[#E0DCD3] disabled:opacity-40 text-[#1A1917] rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {isVerifying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            )}
            <span>Test</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveKey(meta.id, inputVal)}
            disabled={isSaving || !inputVal.trim()}
            className="px-4 py-2.5 bg-[#1A1917] hover:bg-[#2E2C29] disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>Save</span>
          </button>
          {isConfigured && (
            <button
              type="button"
              title="Remove saved key"
              onClick={() => handleSaveKey(meta.id, "")}
              disabled={isSaving}
              className="px-3 py-2.5 bg-white hover:bg-rose-50 border border-[#E0DCD3] hover:border-rose-200 text-rose-600 rounded-xl text-xs font-bold transition-all flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="auth-theme relative min-h-screen w-full flex flex-col items-center justify-center bg-[#F6F4EE] text-[#1A1917] font-sans">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#1A1917]" />
          <p className="text-xs font-semibold text-[#59554A]">Loading Organization Settings...</p>
        </div>
      </div>
    );
  }

  // Gate the entire page for admin role
  if (currentUser && currentUser.role !== "admin") {
    return (
      <div className="auth-theme relative min-h-screen w-full flex items-center justify-center p-6 bg-[#F6F4EE] text-[#1A1917] font-sans">
        <div className="max-w-md w-full bg-white border border-[#E3DFD5] p-8 rounded-3xl text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <Shield className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold text-[#1A1917] mb-2">Admin Access Required</h1>
          <p className="text-[#59554A] mb-6 text-xs leading-relaxed">
            Only Organization Administrators have permission to manage team accounts, custom branding parameters, and institutional BYOK API configurations.
          </p>
          <div className="flex items-center justify-center gap-3">
            <Link
              href="/settings"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FAF8F5] border border-[#E0DCD3] hover:bg-[#F2EFE8] text-[#1A1917] rounded-xl text-xs font-bold transition-all shadow-2xs"
            >
              <User className="w-4 h-4" /> User Settings
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#1A1917] hover:bg-[#2E2C29] text-white rounded-xl text-xs font-bold transition-all shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" /> Return to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-theme relative min-h-screen w-full flex flex-col bg-[#F6F4EE] text-[#1A1917] antialiased font-sans">
      {/* ── Subtle Ambient Texture ───────────────────────────────────────── */}
      <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(#D8D4C9_1px,transparent_1px)] [background-size:26px_26px] opacity-[0.35]" />
        <div className="absolute w-[520px] h-[520px] rounded-full bg-amber-300/20 blur-[130px] -top-40 -left-28" />
        <div className="absolute w-[560px] h-[560px] rounded-full bg-emerald-200/25 blur-[140px] -bottom-48 -right-32" />
      </div>

      {/* ── Top Header Bar ────────────────────────────────────────────────── */}
      <header className="relative z-20 h-[68px] w-full bg-white border-b border-[#E3DFD5] px-5 sm:px-6 flex items-center justify-between shrink-0 shadow-2xs">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="flex items-center gap-3 group"
            aria-label="Back to dashboard"
          >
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

          <div className="h-4 w-[1px] bg-[#E3DFD5]" />

          <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-[#59554A]">
            <span>Settings</span>
            <span className="text-[#9C978B]">/</span>
            <span className="text-[#1A1917] font-bold">{org?.name || "Organization"} Administration</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-[#E6F4EA] border border-[#CEEAD6] rounded-full text-[10px] font-bold text-[#137333] uppercase tracking-wider">
            <Shield className="w-3.5 h-3.5 text-emerald-600" />
            <span>Admin Console</span>
          </div>

          <Link
            href="/"
            className="h-9 px-3.5 flex items-center gap-1.5 bg-white border border-[#E0DCD3] rounded-xl text-xs font-bold text-[#1A1917] hover:bg-[#FAF8F5] hover:border-[#D5D0C3] transition-all duration-200 shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back to Dashboard</span>
            <span className="sm:hidden">Dashboard</span>
          </Link>
        </div>
      </header>

      {/* ── Main Layout Body ──────────────────────────────────────────────── */}
      <div className="relative z-10 flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 md:p-8 flex flex-col md:flex-row gap-6">
        {/* Navigation Sidebar */}
        <aside className="w-full md:w-64 shrink-0 space-y-2">
          {/* Org Info Card */}
          <div className="p-4 rounded-2xl bg-white border border-[#E3DFD5] mb-3 flex items-center gap-3 shadow-2xs">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-extrabold text-xs shadow-xs">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[#1A1917] truncate">{org?.name || "EquiGen Org"}</div>
              <span className="inline-block mt-0.5 text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333]">
                {users.length} {users.length === 1 ? "Member" : "Members"}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            {[
              { id: "team" as const, label: "Team Management", desc: "User seats, roles & permissions", icon: Users },
              { id: "branding" as const, label: "Branding & Theme", desc: "Colors, logo & report style", icon: Palette },
              { id: "keys" as const, label: "API Keys (BYOK)", desc: "Org-wide Groq & OpenAI keys", icon: Key },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-left transition-all cursor-pointer ${
                    isActive
                      ? "bg-[#1A1917] text-white shadow-xs font-bold"
                      : "bg-white/60 hover:bg-white text-[#59554A] hover:text-[#1A1917] border border-[#E3DFD5]/70 hover:border-[#E3DFD5]"
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-amber-400" : "text-[#7A7569]"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs leading-tight font-bold">{item.label}</div>
                    <div className={`text-[10px] leading-tight mt-0.5 truncate ${isActive ? "text-zinc-300" : "text-[#9C978B]"}`}>
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* User Settings Switch Link */}
          <div className="pt-3 border-t border-[#E3DFD5]">
            <Link
              href="/settings"
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#59554A] hover:text-[#1A1917] bg-white/40 hover:bg-white border border-[#E3DFD5]/60 hover:border-[#E3DFD5] transition-all group"
            >
              <User className="w-4 h-4 text-indigo-600 group-hover:scale-105 transition-transform" />
              <div className="min-w-0 flex-1">
                <span className="font-bold text-[#1A1917]">User Settings</span>
                <span className="block text-[10px] text-[#9C978B]">My analyst profile &amp; keys</span>
              </div>
            </Link>
          </div>
        </aside>

        {/* Tab Detail Component */}
        <main className="flex-1 bg-white border border-[#E3DFD5] rounded-2xl p-6 sm:p-8 space-y-6 shadow-xs relative z-10">
          {/* Notifications Banner */}
          {error && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-[#E6F4EA] border border-[#CEEAD6] text-[#137333] text-xs font-semibold animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* TEAM MANAGEMENT TAB */}
          {activeTab === "team" && (
            <div className="space-y-6">
              <div className="border-b border-[#E3DFD5] pb-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E3DFD5] text-[10px] font-bold text-[#7A7569] uppercase tracking-wider mb-2">
                  <Users className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Team Directory</span>
                </div>
                <h2 className="text-lg font-extrabold text-[#1A1917] tracking-tight">
                  Team Members &amp; Analyst Access
                </h2>
                <p className="text-xs text-[#59554A] mt-1 leading-relaxed">
                  Provision accounts for research analysts, Registered Analysts (RA), and compliance administrators.
                </p>
              </div>

              {/* Add User Card */}
              <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-4">
                <h3 className="text-xs font-extrabold text-[#1A1917] uppercase tracking-wider flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-emerald-600" />
                  <span>Add Team Member</span>
                </h3>

                <form onSubmit={handleAddUser} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">Full Name</label>
                    <input
                      type="text"
                      placeholder="Jane Analyst"
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] placeholder-[#9C978B] focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">Email Address</label>
                    <input
                      type="email"
                      placeholder="jane@company.com"
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] placeholder-[#9C978B] focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">Temporary Password</label>
                    <input
                      type="password"
                      placeholder="••••••••"
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] placeholder-[#9C978B] focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">Role</label>
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans cursor-pointer"
                    >
                      <option value="analyst">Equity Analyst</option>
                      <option value="reviewer">Registered Analyst (RA)</option>
                      <option value="admin">Organization Administrator</option>
                    </select>
                  </div>

                  {newUserRole === "reviewer" && (
                    <div className="md:col-span-2">
                      <label className="text-xs font-bold text-emerald-800 block mb-1.5">SEBI Registration Number</label>
                      <input
                        type="text"
                        placeholder="INH000012345"
                        value={newUserSebi}
                        onChange={(e) => setNewUserSebi(e.target.value.toUpperCase())}
                        className="w-full px-3.5 py-2.5 bg-white border border-emerald-300 rounded-xl text-xs font-mono text-[#1A1917] focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500/20 transition-all"
                        required={newUserRole === "reviewer"}
                      />
                    </div>
                  )}

                  <div className="md:col-span-2 pt-2">
                    <button
                      type="submit"
                      disabled={addingUser}
                      className="flex items-center justify-center gap-2 px-5 py-2.5 bg-[#1A1917] hover:bg-[#2E2C29] disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      {addingUser ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="w-3.5 h-3.5" />
                      )}
                      <span>{addingUser ? "Adding Team Member..." : "Create Team Member Account"}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Members List Table */}
              <div className="p-5 rounded-2xl bg-[#FAF8F5] border border-[#E3DFD5] space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold text-[#1A1917] uppercase tracking-wider flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-600" />
                    <span>Active Team Directory</span>
                  </h3>
                  <span className="text-xs font-semibold text-[#7A7569]">
                    {users.length} {users.length === 1 ? "seat active" : "seats active"}
                  </span>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#E3DFD5] bg-white">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#E3DFD5] bg-[#FAF8F5] text-[#59554A] font-bold">
                        <th className="py-3 px-4 uppercase tracking-wider text-[10px]">Name</th>
                        <th className="py-3 px-4 uppercase tracking-wider text-[10px]">Email</th>
                        <th className="py-3 px-4 uppercase tracking-wider text-[10px]">Role</th>
                        <th className="py-3 px-4 uppercase tracking-wider text-[10px]">SEBI Reg No</th>
                        <th className="py-3 px-4 uppercase tracking-wider text-[10px]">Added</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3DFD5]">
                      {users.map((member) => (
                        <tr key={member.id} className="text-[#1A1917] hover:bg-[#FAF8F5]/60 transition-colors">
                          <td className="py-3 px-4 font-bold text-[#1A1917]">{member.name}</td>
                          <td className="py-3 px-4 text-[#59554A]">{member.email}</td>
                          <td className="py-3 px-4 capitalize">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                member.role === "admin"
                                  ? "bg-indigo-50 border-indigo-200 text-indigo-700"
                                  : member.role === "reviewer"
                                  ? "bg-[#E6F4EA] border-[#CEEAD6] text-[#137333]"
                                  : "bg-[#F1EFEA] border-[#E3DFD5] text-[#7A7569]"
                              }`}
                            >
                              {member.role === "reviewer" ? "Registered Analyst" : member.role}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#59554A]">
                            {member.sebiRegNo || "—"}
                          </td>
                          <td className="py-3 px-4 text-[#7A7569]">
                            {new Date(member.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* BRANDING TAB */}
          {activeTab === "branding" && (
            <div className="space-y-6">
              <div className="border-b border-[#E3DFD5] pb-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E3DFD5] text-[10px] font-bold text-[#7A7569] uppercase tracking-wider mb-2">
                  <Palette className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Firm Identity</span>
                </div>
                <h2 className="text-lg font-extrabold text-[#1A1917] tracking-tight">
                  Branding Parameters &amp; Report Styling
                </h2>
                <p className="text-xs text-[#59554A] mt-1 leading-relaxed">
                  Customize the organization logo, firm title, and primary color accents stamped onto generated institutional research reports and Excel financial models.
                </p>
              </div>

              <form onSubmit={handleUpdateBranding} className="space-y-5 max-w-xl">
                <div>
                  <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                    Organization / Corporate Name
                  </label>
                  <input
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E0DCD3] rounded-xl text-xs text-[#1A1917] focus:bg-white focus:outline-none focus:border-[#1A1917] focus:ring-1 focus:ring-[#1A1917]/20 transition-all font-sans"
                    required
                  />
                  <span className="text-[10px] text-[#7A7569] mt-1 block">
                    Printed at the top header of all official research notes and tear sheets.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                      Primary Brand Color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        className="w-10 h-10 p-0 border border-[#E0DCD3] rounded-xl cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value)}
                        className="flex-1 px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E0DCD3] rounded-xl text-xs font-mono text-[#1A1917] focus:bg-white focus:outline-none focus:border-[#1A1917] transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#1A1917] block mb-1.5">
                      Accent Highlight Color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="w-10 h-10 p-0 border border-[#E0DCD3] rounded-xl cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="flex-1 px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E0DCD3] rounded-xl text-xs font-mono text-[#1A1917] focus:bg-white focus:outline-none focus:border-[#1A1917] transition-all"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingBranding}
                    className="flex items-center gap-2 px-5 py-2.5 bg-[#1A1917] hover:bg-[#2E2C29] disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    {savingBranding ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{savingBranding ? "Saving Branding..." : "Save Branding Configurations"}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* API KEYS TAB */}
          {activeTab === "keys" && (
            <div className="space-y-8">
              <div className="border-b border-[#E3DFD5] pb-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FAF8F5] border border-[#E3DFD5] text-[10px] font-bold text-[#7A7569] uppercase tracking-wider mb-2">
                  <Key className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Institutional & Local BYOK</span>
                </div>
                <h2 className="text-lg font-extrabold text-[#1A1917] tracking-tight">
                  LLM & Financial Dataset API Keys
                </h2>
                <p className="text-xs text-[#59554A] mt-1 leading-relaxed">
                  Configure your own LLM and Financial Dataset API keys. All keys are encrypted at rest with AES-256-GCM and used across both Web and local Desktop workspaces.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#59554A]">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>LLM Providers (BYOK)</span>
                </div>
                <div className="space-y-3">
                  {LLM_PROVIDERS.map(renderByokProviderCard)}
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-[#E3DFD5]">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#59554A]">
                  <Database className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Financial Dataset Providers (BYOK)</span>
                </div>
                <div className="space-y-3">
                  {FINANCIAL_DATASET_PROVIDERS.map(renderByokProviderCard)}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
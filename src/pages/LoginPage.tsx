import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  BellRing,
  ChefHat,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Store,
  User,
} from "lucide-react";
import { api } from "../lib/api";
import { useToast } from "../components/ui/ToastProvider";

export function LoginPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get("next") || "/dapur";

  const [checking, setChecking] = useState(true);
  const [hasOwner, setHasOwner] = useState(true);
  const [email, setEmail] = useState("");
  const [nama, setNama] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .getMe()
      .then((res) => {
        setHasOwner(res.has_owner);
        if (res.staff) {
          const dest =
            nextPath.startsWith("/admin") && res.staff.role !== "owner" ? "/dapur" : nextPath;
          navigate(dest, { replace: true });
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [navigate, nextPath]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg("");
    setSubmitting(true);
    try {
      const res = hasOwner
        ? await api.login(email.trim(), password)
        : await api.bootstrapOwner(email.trim(), nama.trim() || "Owner Teras Mbun", password);

      toast(hasOwner ? `Selamat datang, ${res.staff.nama}!` : "Akun Owner pertama berhasil dibuat!");
      const dest =
        nextPath.startsWith("/admin") && res.staff.role !== "owner" ? "/dapur" : nextPath;
      navigate(dest, { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Login gagal.";
      setErrorMsg(msg);
      toast(msg, "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="tm-view-enter flex min-h-dvh flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-[820px]">
        <div className="grid grid-cols-1 overflow-hidden rounded-3xl border border-white/25 bg-[#FFFBF4]/97 shadow-[0_24px_64px_rgba(10,5,2,0.52)] md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
          {/* Panel Kiri: Identitas Teras Mbun (adaptasi split bento osistarpanone) */}
          <section
            className="relative flex flex-col justify-between overflow-hidden border-b border-white/15 bg-[#22120B] text-[#FFF8EE] md:border-b-0 md:border-r"
            style={{
              backgroundImage:
                "radial-gradient(circle at 92% 14%, rgba(245,158,11,0.18), transparent 44%)",
            }}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#F59E0B] via-[#FBBF24] to-[#C2410C]" />

            <div className="relative z-10 flex flex-1 flex-col justify-between gap-5 p-5 md:p-7">
              <div>
                <div className="flex items-center gap-3 md:flex-col md:items-start">
                  <span className="tm-logo-tilt flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-[#2A1810] shadow-[0_6px_18px_rgba(245,158,11,0.42)] md:h-14 md:w-14">
                    {hasOwner ? (
                      <ChefHat className="h-6 w-6 md:h-7 md:w-7" strokeWidth={2.3} />
                    ) : (
                      <ShieldCheck className="h-6 w-6 md:h-7 md:w-7" strokeWidth={2.3} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F59E0B]/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#FBBF24]">
                      <Store className="h-3 w-3" /> Portal Internal Warung
                    </span>
                    <h2 className="font-display mt-1 text-xl font-bold leading-tight text-[#FFF8EE] md:text-2xl">
                      Teras Mbun
                    </h2>
                  </div>
                </div>
                <p className="mt-2 hidden text-xs leading-relaxed text-[#E7D8C9]/80 md:block">
                  Pusat kendali dapur real-time, menu &amp; stok, zona ongkir, voucher promo, dan
                  analitik omzet harian.
                </p>
              </div>

              {/* 3 Perk Cards (Desktop >=768px) */}
              <div className="hidden flex-col gap-2.5 md:flex">
                <div className="flex items-start gap-2.5 rounded-2xl border border-white/12 bg-white/[0.06] p-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#C2410C] text-white">
                    <BellRing className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#FFF8EE]">Dapur Real-Time &amp; Alarm</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#E7D8C9]/70">
                      Pesanan baru &amp; bukti bayar langsung masuk dengan notifikasi suara.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-2xl border border-white/12 bg-white/[0.06] p-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F59E0B] text-[#2A1810]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#FFF8EE]">Stok Cepat &amp; Cetak 58mm</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#E7D8C9]/70">
                      Tandai menu habis 1 tap dan cetak nota thermal langsung dari HP.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-2xl border border-white/12 bg-white/[0.06] p-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#FFF8EE]">Sesi Terenkripsi</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#E7D8C9]/70">
                      Login berbasis akun &amp; peran Owner/Dapur dengan cookie HttpOnly aman.
                    </p>
                  </div>
                </div>
              </div>

              <div className="hidden border-t border-dashed border-white/15 pt-3 text-[11px] font-semibold text-[#E7D8C9]/55 md:block">
                terasmbun.my.id · Cloudflare Workers + Neon
              </div>
            </div>
          </section>

          {/* Panel Kanan: Form Masuk / Bootstrap Owner */}
          <main className="flex flex-col justify-between p-6 sm:p-8">
            <div>
              <div className="mb-5 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#2A1810] px-3 py-1.5 text-xs font-extrabold text-[#FBBF24] shadow-xs">
                  <KeyRound className="h-3.5 w-3.5" />
                  {hasOwner ? "Login Staf" : "Setup Owner Pertama"}
                </span>
                <Link
                  to="/"
                  className="tm-press inline-flex items-center gap-1 rounded-xl border border-[#E5D9C5] bg-white px-2.5 py-1.5 text-xs font-bold text-[#6E5A4B] hover:border-[#D97706] hover:text-[#2A1810]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Storefront
                </Link>
              </div>

              <h1 className="font-display text-2xl font-bold leading-tight text-[#2A1810]">
                {hasOwner ? "Selamat Datang Kembali!" : "Klaim Akun Owner"}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[#6E5A4B]">
                {hasOwner
                  ? "Masuk pakai email & password akun Owner atau staf Dapur."
                  : "Database Neon masih baru — buat akun Owner pertamamu untuk membuka Dapur & Admin."}
              </p>

              {checking ? (
                <div className="space-y-3 py-8">
                  <div className="tm-skel h-11 w-full rounded-xl" />
                  <div className="tm-skel h-11 w-full rounded-xl" />
                  <div className="tm-skel h-12 w-full rounded-2xl" />
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                  {!hasOwner && (
                    <div>
                      <label
                        htmlFor="tm-owner-name"
                        className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#6E5A4B]"
                      >
                        Nama Owner
                      </label>
                      <div className="relative flex items-center">
                        <User className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#8A7460]" />
                        <input
                          id="tm-owner-name"
                          type="text"
                          required
                          value={nama}
                          onChange={(e) => setNama(e.target.value)}
                          placeholder="Nama kamu"
                          className="w-full rounded-xl border border-[#DFD3C3] bg-white py-2.5 pl-10 pr-3.5 text-sm font-medium outline-none transition focus:border-[#D97706] focus:ring-2 focus:ring-[#D97706]/20"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="tm-login-email"
                      className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#6E5A4B]"
                    >
                      Email
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#8A7460]" />
                      <input
                        id="tm-login-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@terasmbun.my.id"
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white py-2.5 pl-10 pr-3.5 text-sm font-medium outline-none transition focus:border-[#D97706] focus:ring-2 focus:ring-[#D97706]/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="tm-login-pw"
                      className="mb-1 block text-[11px] font-extrabold uppercase tracking-wider text-[#6E5A4B]"
                    >
                      Password
                    </label>
                    <div className="relative flex items-center">
                      <Lock className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#8A7460]" />
                      <input
                        id="tm-login-pw"
                        type={showPw ? "text" : "password"}
                        required
                        minLength={hasOwner ? 1 : 8}
                        autoComplete={hasOwner ? "current-password" : "new-password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={hasOwner ? "Masukkan password" : "Minimal 8 karakter"}
                        className="w-full rounded-xl border border-[#DFD3C3] bg-white py-2.5 pl-10 pr-11 text-sm font-medium outline-none transition focus:border-[#D97706] focus:ring-2 focus:ring-[#D97706]/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? "Sembunyikan password" : "Tampilkan password"}
                        className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-lg text-[#8A7460] transition hover:bg-[#F3ECE0] hover:text-[#2A1810]"
                      >
                        {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="tm-view-enter flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-bold text-red-700"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="tm-press mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#2A1810] to-[#43271A] py-3.5 text-sm font-extrabold text-[#FFF8EE] shadow-md hover:from-[#C2410C] hover:to-[#EA580C] disabled:opacity-50"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <KeyRound className="h-4 w-4 text-[#FBBF24]" />
                    )}
                    <span>{hasOwner ? "Masuk Sekarang" : "Buat Akun Owner & Masuk"}</span>
                  </button>
                </form>
              )}
            </div>

            {hasOwner && (
              <div className="mt-6 border-t border-dashed border-[#E5D9C5] pt-4 text-center text-xs text-[#6E5A4B]">
                Punya kode undangan staf dapur?{" "}
                <Link to="/staff-daftar" className="font-extrabold text-[#C2410C] hover:underline">
                  Daftar di sini
                </Link>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

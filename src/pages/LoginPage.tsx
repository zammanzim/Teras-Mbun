import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, ChefHat, KeyRound, Loader2, ShieldCheck } from "lucide-react";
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
      toast(err instanceof Error ? err.message : "Login gagal.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link
          to="/"
          className="mb-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2A1810]/65 px-3 py-1.5 text-xs font-bold text-[#FFF8EE] backdrop-blur-sm hover:bg-[#2A1810]/85"
        >
          <ArrowLeft className="h-4 w-4 text-[#FBBF24]" /> Kembali ke Storefront
        </Link>

        <div className="rounded-3xl border border-white/40 bg-[#FFFBF4]/96 p-6 shadow-xl sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#2A1810] text-[#F59E0B] shadow-sm">
            {hasOwner ? <ChefHat className="h-7 w-7" /> : <ShieldCheck className="h-7 w-7" />}
          </div>

          <h1 className="font-display mt-4 text-center text-2xl font-bold text-[#2A1810]">
            {hasOwner ? "Masuk Staf Teras Mbun" : "Setup Akun Owner Pertama"}
          </h1>
          <p className="mt-1 text-center text-xs leading-relaxed text-[#6E5A4B]">
            {hasOwner
              ? "Khusus akun Owner & staf Dapur yang terdaftar."
              : "Database Neon masih baru — buat akun Owner pertamamu untuk membuka Dapur & Admin."}
          </p>

          {checking ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-[#C2410C]" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {!hasOwner && (
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Nama Owner</span>
                  <input
                    type="text"
                    required
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    placeholder="Nama kamu"
                    className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706] focus:bg-white"
                  />
                </label>
              )}

              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@terasmbun.my.id"
                  className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706] focus:bg-white"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Password</span>
                <input
                  type="password"
                  required
                  minLength={hasOwner ? 1 : 8}
                  autoComplete={hasOwner ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={hasOwner ? "Masukkan password" : "Minimal 8 karakter"}
                  className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706] focus:bg-white"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2A1810] py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#C2410C] disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                {hasOwner ? "Masuk" : "Buat Akun Owner & Masuk"}
              </button>
            </form>
          )}

          {hasOwner && (
            <p className="mt-5 text-center text-xs text-[#6E5A4B]">
              Punya kode undangan staf dapur?{" "}
              <Link to="/staff-daftar" className="font-bold text-[#C2410C] hover:underline">
                Daftar di sini
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

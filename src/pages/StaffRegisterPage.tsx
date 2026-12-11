import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, UserPlus } from "lucide-react";
import { api } from "../lib/api";
import { useToast } from "../components/ui/ToastProvider";

export function StaffRegisterPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [code, setCode] = useState(searchParams.get("code") || "");
  const [nama, setNama] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.registerInvite(code.trim().toUpperCase(), nama.trim(), email.trim(), password);
      toast(`Akun ${res.staff.role} berhasil dibuat!`);
      navigate("/dapur", { replace: true });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Pendaftaran gagal.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link
          to="/login"
          className="mb-4 inline-flex items-center gap-1.5 rounded-xl bg-[#2A1810]/65 px-3 py-1.5 text-xs font-bold text-[#FFF8EE] backdrop-blur-sm hover:bg-[#2A1810]/85"
        >
          <ArrowLeft className="h-4 w-4 text-[#FBBF24]" /> Kembali ke Login
        </Link>

        <div className="rounded-3xl border border-white/40 bg-[#FFFBF4]/96 p-6 shadow-xl sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FEF3C7] text-[#C2410C]">
            <UserPlus className="h-7 w-7" />
          </div>
          <h1 className="font-display mt-4 text-center text-2xl font-bold text-[#2A1810]">
            Daftar Akun Staf
          </h1>
          <p className="mt-1 text-center text-xs text-[#6E5A4B]">
            Masukkan kode undangan 1x pakai yang diberikan Owner Teras Mbun.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Kode Undangan</span>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-center font-mono text-base font-bold tracking-widest uppercase outline-none focus:border-[#D97706] focus:bg-white"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Nama Lengkap</span>
              <input
                type="text"
                required
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Nama staf"
                className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706] focus:bg-white"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staf@email.com"
                className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706] focus:bg-white"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#6E5A4B]">Password Baru</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF7F2]/50 px-3.5 py-2.5 text-sm outline-none focus:border-[#D97706] focus:bg-white"
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#C2410C] py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#9A3412] disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Daftar & Masuk Dapur
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Copy, KeyRound, Loader2, Shield, Trash2, UserCheck, UserX } from "lucide-react";
import type { StaffInvite, StaffRole, StaffUser } from "../../../shared/types";
import { api } from "../../lib/api";
import { useToast } from "../ui/ToastProvider";

export function StaffManager({ currentStaffId }: { currentStaffId: string }) {
  const { toast } = useToast();
  const [staffList, setStaffList] = useState<StaffUser[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [loading, setLoading] = useState(true);

  const [role, setRole] = useState<StaffRole>("dapur");
  const [note, setNote] = useState("");
  const [creating, setCreating] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await api.adminGetStaff();
      setStaffList(res.staff);
      setInvites(res.invites);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal memuat daftar staf.", "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.adminCreateInvite(role, note.trim() || undefined);
      setNote("");
      toast(`Kode undangan ${res.invite.code} siap dibagikan!`);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal membuat undangan.", "error");
    } finally {
      setCreating(false);
    }
  }

  function copyInviteLink(code: string) {
    const link = `${window.location.origin}/staff-daftar?code=${code}`;
    navigator.clipboard
      ?.writeText(link)
      .then(() => toast("Link pendaftaran staf disalin!"))
      .catch(() => toast("Gagal menyalin link.", "error"));
  }

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-[#C2410C]" />
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Daftar Staf Terdaftar */}
      <section className="space-y-4 rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-[#2A1810]" />
          <h2 className="font-display text-lg font-bold text-[#2A1810]">Daftar Akun Staf</h2>
        </div>

        <div className="divide-y divide-[#F3ECE0]">
          {staffList.map((s) => {
            const isMe = s.id === currentStaffId;
            return (
              <div key={s.id} className="flex items-center justify-between gap-2 py-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-[#2A1810]">{s.nama}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        s.role === "owner"
                          ? "bg-[#FEF3C7] text-[#92400E]"
                          : "bg-blue-50 text-blue-800"
                      }`}
                    >
                      {s.role}
                    </span>
                    {!s.aktif && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        Nonaktif
                      </span>
                    )}
                    {isMe && (
                      <span className="text-[10px] font-bold text-[#15803D]">(Kamu)</span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-[#6E5A4B]">{s.email}</p>
                </div>

                {!isMe && (
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.adminUpdateStaff(s.id, { aktif: !s.aktif });
                        toast(s.aktif ? "Akses staf dinonaktifkan." : "Staf diaktifkan kembali.");
                        load();
                      }}
                      className="rounded-xl border border-[#EAE2D6] p-2 text-[#6E5A4B] hover:text-[#2A1810]"
                      title={s.aktif ? "Nonaktifkan akses" : "Aktifkan kembali"}
                    >
                      {s.aktif ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5 text-[#15803D]" />}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Hapus permanen akun ${s.email}?`)) return;
                        await api.adminDeleteStaff(s.id);
                        toast("Akun staf dihapus.");
                        load();
                      }}
                      className="rounded-xl border border-red-100 p-2 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Buat Kode Undangan 1x Pakai */}
      <section className="space-y-4 rounded-3xl border border-[#EAE2D6] bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-[#C2410C]" />
          <h2 className="font-display text-lg font-bold text-[#2A1810]">Undang Staf Baru</h2>
        </div>

        <form onSubmit={handleCreateInvite} className="space-y-2.5 rounded-2xl bg-[#FAF7F2] p-3.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={role}
              onChange={(e) => setRole(e.target.value === "owner" ? "owner" : "dapur")}
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 font-bold"
            >
              <option value="dapur">Role: Dapur (Pesanan & Stok)</option>
              <option value="owner">Role: Owner (Akses Penuh)</option>
            </select>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Catatan (mis. Shift Sore)"
              className="rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="w-full rounded-xl bg-[#2A1810] py-2.5 font-bold text-white hover:bg-[#C2410C] disabled:opacity-50"
          >
            {creating ? "Membuat kode…" : "Buat Kode Undangan (Berlaku 24 Jam)"}
          </button>
        </form>

        <div className="divide-y divide-[#F3ECE0]">
          {invites.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#8A7460]">Belum ada riwayat undangan.</p>
          ) : (
            invites.map((inv) => {
              const expired = new Date(inv.expires_at).getTime() < Date.now();
              const active = !inv.used_at && !expired;
              return (
                <div key={inv.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-extrabold text-[#2A1810]">{inv.code}</span>
                      <span className="rounded bg-[#F3ECE0] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#6E5A4B]">
                        {inv.role}
                      </span>
                      {inv.used_at ? (
                        <span className="text-[10px] font-bold text-[#15803D]">Terpakai</span>
                      ) : expired ? (
                        <span className="text-[10px] font-bold text-red-600">Kedaluwarsa</span>
                      ) : (
                        <span className="text-[10px] font-bold text-[#D97706]">Aktif</span>
                      )}
                    </div>
                    {inv.note && <p className="text-[11px] text-[#8A7460]">{inv.note}</p>}
                  </div>
                  <div className="flex gap-1">
                    {active && (
                      <button
                        type="button"
                        onClick={() => copyInviteLink(inv.code)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FEF3C7] px-2.5 py-1.5 font-bold text-[#92400E] hover:bg-[#FDE68A]"
                      >
                        <Copy className="h-3 w-3" /> Salin Link
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await api.adminDeleteInvite(inv.id);
                        load();
                      }}
                      className="rounded-lg border border-red-100 p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

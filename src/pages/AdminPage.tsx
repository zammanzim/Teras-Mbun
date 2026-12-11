import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BarChart3,
  ChefHat,
  Loader2,
  LogOut,
  Settings,
  ShieldCheck,
  Store,
  Tag,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import type { StaffUser } from "../../shared/types";
import { api } from "../lib/api";
import { AnalyticsPanel } from "../components/admin/AnalyticsPanel";
import { MenuManager } from "../components/admin/MenuManager";
import { StaffManager } from "../components/admin/StaffManager";
import { StoreSettingsPanel } from "../components/admin/StoreSettingsPanel";
import { VoucherZoneManager } from "../components/admin/VoucherZoneManager";
import { useToast } from "../components/ui/ToastProvider";

type AdminTab = "menu" | "promo" | "settings" | "staff" | "analytics";

export function AdminPage() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<AdminTab>("menu");

  useEffect(() => {
    api
      .getMe()
      .then((res) => {
        if (!res.staff) {
          navigate("/login?next=/admin", { replace: true });
        } else if (res.staff.role !== "owner") {
          toast("Halaman Admin khusus Owner.", "error");
          navigate("/dapur", { replace: true });
        } else {
          setStaff(res.staff);
        }
      })
      .catch(() => navigate("/login?next=/admin", { replace: true }))
      .finally(() => setLoading(false));
  }, [navigate, toast]);

  async function handleLogout() {
    await api.logout();
    navigate("/login", { replace: true });
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-[#FBBF24]" />
      </div>
    );
  }

  if (!staff) return null;

  return (
    <div className="min-h-dvh pb-16">
      <header className="sticky top-0 z-30 border-b border-white/12 bg-[#2A1810]/86 text-[#FAF7F2] shadow-sm backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D97706] text-[#2A1810]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="font-display block text-base font-bold">Admin Teras Mbun</span>
              <span className="block text-[11px] text-[#E7D8C9]/80">Owner · {staff.nama}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Link
              to="/dapur"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#15803D] px-3 py-2 text-xs font-bold text-white hover:bg-[#166534]"
            >
              <ChefHat className="h-4 w-4" /> Dapur
            </Link>
            <Link
              to="/"
              className="rounded-xl bg-white/10 p-2 text-[#E7D8C9] hover:bg-white/20"
              title="Storefront"
            >
              <Store className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl bg-white/10 p-2 text-[#E7D8C9] hover:bg-red-600/80 hover:text-white"
              title="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 pt-5">
        {/* Navigasi Tab Admin */}
        <nav className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {(
            [
              ["menu", "Menu & Stok", UtensilsCrossed],
              ["promo", "Voucher & Zona", Tag],
              ["settings", "Warung & QRIS", Settings],
              ["staff", "Staf", Users],
              ["analytics", "Omzet & Analitik", BarChart3],
            ] as Array<[AdminTab, string, typeof UtensilsCrossed]>
          ).map(([key, label, Icon]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold transition ${
                  active
                    ? "border-[#F59E0B] bg-gradient-to-r from-[#F59E0B] to-[#FBBF24] text-[#2A1810] shadow-xs"
                    : "border-white/18 bg-[#2A1810]/70 text-[#FFF8EE] backdrop-blur-sm hover:bg-[#2A1810]/90"
                }`}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            );
          })}
        </nav>

        {tab === "menu" && <MenuManager />}
        {tab === "promo" && <VoucherZoneManager />}
        {tab === "settings" && <StoreSettingsPanel />}
        {tab === "staff" && <StaffManager currentStaffId={staff.id} />}
        {tab === "analytics" && <AnalyticsPanel />}
      </main>
    </div>
  );
}

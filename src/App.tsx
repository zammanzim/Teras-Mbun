import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ToastProvider } from "./components/ui/ToastProvider";
import { GlobalBackground } from "./components/ui/GlobalBackground";
import { PwaUpdatePrompt } from "./components/ui/PwaUpdatePrompt";
import { StorefrontPage } from "./pages/StorefrontPage";
import { MyOrdersPage } from "./pages/MyOrdersPage";
import { LoginPage } from "./pages/LoginPage";
import { StaffRegisterPage } from "./pages/StaffRegisterPage";
import { KitchenPage } from "./pages/KitchenPage";
import { AdminPage } from "./pages/AdminPage";

export function App() {
  return (
    <ToastProvider>
      <GlobalBackground />
      <div className="relative z-10 min-h-dvh">
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<StorefrontPage />} />
            {/* Redirect URL lama v1 agar link pelanggan lama tidak pernah 404 */}
            <Route path="/pesen" element={<Navigate to="/" replace />} />
            <Route path="/pesenan-aku" element={<Navigate to="/pesanan" replace />} />

            <Route path="/pesanan" element={<MyOrdersPage />} />
            <Route path="/pesanan/:token" element={<MyOrdersPage />} />

            <Route path="/login" element={<LoginPage />} />
            <Route path="/staff-daftar" element={<StaffRegisterPage />} />
            <Route path="/dapur" element={<KitchenPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </div>
      <PwaUpdatePrompt />
    </ToastProvider>
  );
}

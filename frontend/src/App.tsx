import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";

import { CartProvider } from "./cart/CartContext";
import { Navbar } from "./components/Navbar";

import { RoleGuard } from "./auth/RoleGuard";
import { Roles } from "./auth/roles";

import { PolicyFooter } from "./components/PolicyFooter";
import { HomePage } from "./pages/HomePage";
import { ForbiddenPage } from "./pages/ForbiddenPage";
import { NotFoundPage } from "./pages/NotFoundPage";

const PoliciesPage = lazy(() => import("./pages/PoliciesPage").then(m => ({ default: m.PoliciesPage })));
const WishlistPage = lazy(() => import("./pages/WishlistPage").then(m => ({ default: m.WishlistPage })));
const PromotionsPage = lazy(() => import("./pages/PromotionsPage").then(m => ({ default: m.PromotionsPage })));
const ProductPage = lazy(() => import("./pages/ProductPage").then(m => ({ default: m.ProductPage })));
const CartPage = lazy(() => import("./pages/CartPage").then(m => ({ default: m.CartPage })));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage").then(m => ({ default: m.CheckoutPage })));
const AccountPage = lazy(() => import("./pages/AccountPage").then(m => ({ default: m.AccountPage })));
const PurchaseHistoryPage = lazy(() => import("./pages/PurchaseHistoryPage").then(m => ({ default: m.PurchaseHistoryPage })));
const PaymentResultPage = lazy(() => import("./pages/PaymentResultPage").then(m => ({ default: m.PaymentResultPage })));
const AdminPage = lazy(() => import("./pages/AdminPage").then(m => ({ default: m.AdminPage })));
const LicensePage = lazy(() => import("./pages/LicensePage").then(m => ({ default: m.LicensePage })));
const TransactionsPage = lazy(() => import("./pages/TransactionsPage").then(m => ({ default: m.TransactionsPage })));
const SupportPage = lazy(() => import("./pages/SupportPage").then(m => ({ default: m.SupportPage })));

export default function App() {
  return (
    <CartProvider>
      <div className="app-shell">
      <Navbar />
      <div className="app-content">
      <Suspense fallback={<div className="container"><p className="muted" role="status">Đang tải...</p></div>}>
      <Routes>
        {/* Public routes */}
        <Route path="/policies" element={<PoliciesPage />} />

        <Route
          path="/"
          element={<HomePage />}
        />

        <Route
          path="/products/:id"
          element={<ProductPage />}
        />

        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/account" element={<AccountPage />} />

        {/* Customer routes */}
        <Route path="/wishlist" element={<RoleGuard allowedRoles={[Roles.CUSTOMER]}><WishlistPage /></RoleGuard>} />

        <Route
          path="/my-licenses"
          element={
            <RoleGuard allowedRoles={[Roles.CUSTOMER]}>
              <PurchaseHistoryPage licenses />
            </RoleGuard>
          }
        />


        <Route
          path="/orders"
          element={
            <RoleGuard allowedRoles={[Roles.CUSTOMER]}>
              <PurchaseHistoryPage />
            </RoleGuard>
          }
        />

        <Route
          path="/payment/result"
          element={
            <RoleGuard allowedRoles={[Roles.CUSTOMER]}>
              <PaymentResultPage />
            </RoleGuard>
          }
        />

        {/* Catalog Manager routes */}

        <Route
          path="/admin"
          element={
            <RoleGuard
              allowedRoles={[Roles.CATALOG_MANAGER]}
            >
              <AdminPage />
            </RoleGuard>
          }
        />

        <Route path="/promotions" element={<RoleGuard allowedRoles={[Roles.PROMOTION_MANAGER]}><PromotionsPage /></RoleGuard>} />

        {/* License Coordinator routes */}

        <Route
          path="/licenses"
          element={
            <RoleGuard
              allowedRoles={[Roles.LICENSE_COORDINATOR]}
            >
              <LicensePage key="inventory" view="inventory" />
            </RoleGuard>
          }
        />

        <Route path="/licenses/import" element={<RoleGuard allowedRoles={[Roles.LICENSE_COORDINATOR]}><LicensePage key="import" view="import" /></RoleGuard>} />
        <Route path="/licenses/suppliers" element={<RoleGuard allowedRoles={[Roles.LICENSE_COORDINATOR]}><LicensePage key="supplier" view="supplier" /></RoleGuard>} />
        <Route path="/licenses/history" element={<RoleGuard allowedRoles={[Roles.LICENSE_COORDINATOR]}><LicensePage key="history" view="history" /></RoleGuard>} />

        {/* Transaction Auditor routes */}

        <Route
          path="/transactions"
          element={
            <RoleGuard
              allowedRoles={[Roles.TRANSACTION_AUDITOR]}
            >
              <TransactionsPage />
            </RoleGuard>
          }
        />

        {/* Support Center (Customer + Staff roles) */}

        <Route
          path="/support"
          element={
            <RoleGuard
              allowedRoles={[
                Roles.CUSTOMER,
                Roles.LICENSE_COORDINATOR,
                Roles.TRANSACTION_AUDITOR,
                Roles.CATALOG_MANAGER,
              ]}
            >
              <SupportPage />
            </RoleGuard>
          }
        />

        {/* Error routes */}

        <Route
          path="/forbidden"
          element={<ForbiddenPage />}
        />

        <Route
          path="*"
          element={<NotFoundPage />}
        />
      </Routes>
      </Suspense>
      </div>
      <PolicyFooter />
      </div>
    </CartProvider>
  );
}

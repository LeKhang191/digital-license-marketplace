import { PurchaseHistoryPage } from "./pages/PurchaseHistoryPage";

import { Route, Routes } from "react-router-dom";

import { CartProvider } from "./cart/CartContext";
import { Navbar } from "./components/Navbar";


import { RoleGuard } from "./auth/RoleGuard";
import { Roles } from "./auth/roles";

import { PoliciesPage, PolicyFooter } from "./pages/PoliciesPage";
import { PromotionsPage } from "./pages/PromotionsPage";
import { HomePage } from "./pages/HomePage";
import { ProductPage } from "./pages/ProductPage";
import { CartPage } from "./pages/CartPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { AccountPage } from "./pages/AccountPage";

import { PaymentResultPage } from "./pages/PaymentResultPage";
import { AdminPage } from "./pages/AdminPage";
import { LicensePage } from "./pages/LicensePage";
import { TransactionsPage } from "./pages/TransactionsPage";
import { SupportPage } from "./pages/SupportPage";
import { ForbiddenPage } from "./pages/ForbiddenPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export default function App() {
  return (
    <CartProvider>
      <div className="app-shell">
      <Navbar />
      <div className="app-content">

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
      </div>
      <PolicyFooter />
      </div>
    </CartProvider>
  );
}

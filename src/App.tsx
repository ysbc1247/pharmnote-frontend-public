import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './app/AppShell'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { LoginPage } from './auth/LoginPage'
import { AccountActivationPage } from './auth/AccountActivationPage'
import { AccountsPage } from './pages/AccountsPage'
import { AuditPage } from './pages/AuditPage'
import { CatalogPage } from './pages/CatalogPage'
import { CourierPage } from './pages/CourierPage'
import { AdminCourierPage } from './pages/courier/AdminCourierPage'
import { DashboardPage } from './pages/DashboardPage'
import { InventoryPage } from './pages/InventoryPage'
import { InternalReceivablesPage } from './pages/InternalReceivablesPage'
import { SuppliersPage } from './pages/SuppliersPage'
import { ManualSalesPage } from './pages/manualSales/ManualSalesPage'
import { TransactionsPage } from './pages/TransactionsPage'
import { SchedulesPage } from './pages/SchedulesPage'
import { ReportsPage } from './pages/ReportsPage'
import { OperationsPage } from './pages/operations/OperationsPage'
import { InternalSupplyAdminPage } from './pages/operations/InternalSupplyAdminPage'
import { PurchaseRequestDetailPage } from './pages/purchaseRequests/PurchaseRequestDetailPage'
import { PurchaseRequestsPage } from './pages/purchaseRequests/PurchaseRequestsPage'
import { PurchaseStatementPage } from './pages/purchaseRequests/PurchaseStatementPage'
import { UsersPage } from './pages/UsersPage'
import { useAuth } from './auth/authContextState'
import { SupplierCourierPage } from './supplier/SupplierCourierPage'
import { SupplierPurchaseRequestDetailPage } from './supplier/SupplierPurchaseRequestDetailPage'
import { SupplierPurchaseRequestsPage } from './supplier/SupplierPurchaseRequestsPage'
import { SupplierReceivablesPage } from './supplier/SupplierReceivablesPage'
import { SupplierPaymentReceiptPage } from './supplier/SupplierPaymentReceiptPage'
import { AdminSupplierPayablesPage } from './supplier/AdminSupplierPayablesPage'
import { SupplierTradeStatementsPage } from './supplier/SupplierTradeStatementsPage'

function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/activate" element={<AccountActivationPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<HomeRedirect />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/catalog" element={<CatalogPage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
          <Route path="/admin/users" element={<UsersPage />} />
          <Route path="/admin/users/:resourceId" element={<UsersPage />} />
          <Route path="/admin/accounts" element={<AccountsPage />} />
          <Route path="/admin/accounts/:resourceId" element={<AccountsPage />} />
          <Route path="/admin/products" element={<CatalogPage />} />
          <Route path="/admin/products/:resourceId" element={<CatalogPage />} />
          <Route path="/admin/suppliers" element={<SuppliersPage />} />
          <Route path="/admin/suppliers/:resourceId" element={<SuppliersPage />} />
          <Route path="/admin/suppliers/payables" element={<AdminSupplierPayablesPage />} />
          <Route path="/admin/suppliers/payables/:payableAccountId" element={<AdminSupplierPayablesPage />} />
          <Route path="/admin/suppliers/payables/:payableAccountId/payments/:paymentId" element={<AdminSupplierPayablesPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/transactions/manual" element={<ManualSalesPage />} />
          <Route path="/admin/visit-schedules" element={<SchedulesPage />} />
          <Route path="/admin/visit-schedules/:resourceId" element={<SchedulesPage />} />
          <Route path="/schedules" element={<Navigate replace to="/admin/visit-schedules" />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/operations" element={<OperationsPage />} />
          <Route path="/transactions/internal-receivables" element={<InternalReceivablesPage />} />
          <Route path="/purchase-requests" element={<RolePurchaseRequestsPage />} />
          <Route path="/purchase-requests/suppliers" element={<RoleSupplierPurchaseRequestsPage />} />
          <Route path="/purchase-requests/internal-supplies" element={<InternalSupplyAdminPage />} />
          <Route path="/purchase-requests/:requestId" element={<RolePurchaseRequestDetailPage />} />
          <Route path="/purchase-requests/:requestId/statement" element={<PurchaseStatementPage />} />
          <Route path="/courier" element={<RoleCourierPage />} />
          <Route path="/courier/:requestId" element={<RoleCourierPage />} />
          <Route path="/courier/:requestId/statements" element={<SupplierTradeStatementsPage />} />
          <Route path="/supplier-receivables" element={<SupplierReceivablesPage />} />
          <Route path="/supplier-receivables/:payableAccountId" element={<SupplierReceivablesPage />} />
          <Route path="/supplier-receivables/:payableAccountId/payments/:paymentId" element={<SupplierPaymentReceiptPage />} />
          <Route path="/audit" element={<AuditPage />} />
        </Route>
      </Route>
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  )
}

function RolePurchaseRequestsPage() {
  const { hasRole } = useAuth()
  return hasRole('supplier') ? <SupplierPurchaseRequestsPage /> : <Navigate replace to="/purchase-requests/suppliers" />
}

function RoleSupplierPurchaseRequestsPage() {
  const { hasRole } = useAuth()
  return hasRole('supplier') ? <Navigate replace to="/purchase-requests" /> : <PurchaseRequestsPage />
}

function RolePurchaseRequestDetailPage() {
  const { hasRole } = useAuth()
  return hasRole('supplier') ? <SupplierPurchaseRequestDetailPage /> : <PurchaseRequestDetailPage />
}

function RoleCourierPage() {
  const { hasRole } = useAuth()
  if (hasRole('admin')) return <AdminCourierPage />
  return hasRole('supplier') ? <SupplierCourierPage /> : <CourierPage />
}

function HomeRedirect() {
  const { session } = useAuth()
  if (!session) {
    return <Navigate replace to="/login" />
  }
  const roles = session.user.roles ?? [session.user.role]
  return <Navigate replace to={roles.includes('supplier') ? '/purchase-requests' : '/dashboard'} />
}

export default App

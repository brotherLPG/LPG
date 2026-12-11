import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from "react-router-dom";
const Dashboard = lazy(() => import('../Pages/Dashboard/Dashboard'));
const Events = lazy(() => import('../Pages/Events/Events'));
const Reports = lazy(() => import('../Pages/Reports/Reports'));
const Summary = lazy(() => import('../Pages/Reports/Summary'));
const Settings = lazy(() => import('../Pages/Settings/Settings'));
const Login = lazy(() => import('../Pages/Login/Login'));
const Cylinders = lazy(() => import('../Pages/Cylinders/Cylinders'));
const Registration = lazy(() => import('../Pages/Registration/Registration'));
const Sales = lazy(() => import('../Pages/SaleReturnSale/Sales/Sales'));
const AddSales = lazy(() => import('../Pages/SaleReturnSale/Sales/AddSales'));
const UpdateSales = lazy(() => import('../Pages/SaleReturnSale/Sales/UpdateSales'));
const ViewSales = lazy(() => import('../Pages/SaleReturnSale/Sales/ViewSales'));
const CreateReturn = lazy(() => import('../Pages/SaleReturnSale/ReturnSales/CreateReturn'));
const Invoices = lazy(() => import('../Pages/Invoices/Invoices'));
const Accounting = lazy(() => import('../Pages/Accounting/Accounting'));
const AddAccount = lazy(() => import('../Pages/Accounting/AddAccount'));
const UpdateAccount = lazy(() => import('../Pages/Accounting/UpdateAccount'));
const ViewAccount = lazy(() => import('../Pages/Accounting/ViewAccount'));
const AccountDetails = lazy(() => import('../Pages/Accounting/AccountDetails'));
const Branches = lazy(() => import('../Pages/Branches/Branches'));
const Notifications = lazy(() => import('../Pages/Notifications/Notifications'));
const UsersRoles = lazy(() => import('../Pages/UsersRoles/UsersRoles'));
const RolePermissions = lazy(() => import('../Pages/UsersRoles/RolePermissions'));
const AddUser = lazy(() => import('../Pages/UsersRoles/AddUser'));
const AddRole = lazy(() => import('../Pages/UsersRoles/AddRole'));
const UpdateRole = lazy(() => import('../Pages/UsersRoles/UpdateRole'));
const UpdateUser = lazy(() => import('../Pages/UsersRoles/UpdateUser'));
const UserDetails = lazy(() => import('../Pages/UsersRoles/UserDetails'));
const RoleDetails = lazy(() => import('../Pages/UsersRoles/RoleDetails'));
const Customers = lazy(() => import('../Pages/Customers/Customers'));
const AddCustomers = lazy(() => import('../Pages/Customers/addCustomers'));
const UpdateCustomer = lazy(() => import('../Pages/Customers/updateCustomer'));
const CustomerDetails = lazy(() => import('../Pages/Customers/CustomerDetails'));
const Suppliers = lazy(() => import('../Pages/Suppliers/Suppliers'));
const CylinderTypes = lazy(() => import('../Pages/Cylinders/CylinderTypes'));
const Employees = lazy(() => import('../Pages/Employees/Employees'));
const AuditLogs = lazy(() => import('../Pages/AuditLogs/AuditLogs'));
const ServerLogs = lazy(() => import('../Pages/ServerLogs/ServerLogs'));
const StorageTanks = lazy(() => import('../Pages/StorageTanks/StorageTanks'));
const Expenses = lazy(() => import('../Pages/Expenses/Expenses'));
const AddExpenses = lazy(() => import('../Pages/Expenses/addExpenses'));
const UpdateExpenses = lazy(() => import('../Pages/Expenses/UpdateExpenses'));
const ViewExpense = lazy(() => import('../Pages/Expenses/ViewExpense'));
const AddEmployee = lazy(() => import('../Pages/Employees/addEmployee'));
const UpdateEmployee = lazy(() => import('../Pages/Employees/updateEmployee'));
const EmployeeDetails = lazy(() => import('../Pages/Employees/EmployeeDetails'));
const AddSupplier = lazy(() => import('../Pages/Suppliers/addSupplier'));
const AddCylinderType = lazy(() => import('../Pages/Cylinders/addCylinderType'));
const UpdateCylinderType = lazy(() => import('../Pages/Cylinders/updateCylinderType'));
const ViewCylinderType = lazy(() => import('../Pages/Cylinders/ViewCylinderType'));
const Inventory = lazy(() => import('../Pages/Inventory/inventory'));
const AddInventoryItem = lazy(() => import('../Pages/Inventory/AddInventoryItem'));
const UpdateInventoryItem = lazy(() => import('../Pages/Inventory/UpdateInventoryItem'));
const ViewInventoryItem = lazy(() => import('../Pages/Inventory/ViewInventoryItem'));
const LpgReceipts = lazy(() => import('../Pages/LPGReceipts/LpgReceipts'));
const GasLeaks = lazy(() => import('../Pages/GasLeaks/GasLeaks'));
const RecordGasLeak = lazy(() => import('../Pages/GasLeaks/RecordGasLeak'));
const ReceiveLpg = lazy(() => import('../Pages/LPGReceipts/ReceiveLpg'));
const Payments = lazy(() => import('../Pages/Payments/Payments'));
const AddPayment = lazy(() => import('../Pages/Payments/addPayment'));
const GasReserves = lazy(() => import('../Pages/GasReserves/GasReserves'));
const RecordGasReserve = lazy(() => import('../Pages/GasReserves/RecordGasReserve'));
const FillingBatches = lazy(() => import('../Pages/FillingBatches/FillingBatches'));
const CreateBatch = lazy(() => import('../Pages/FillingBatches/CreateBatch'));
const UpdateBatch = lazy(() => import('../Pages/FillingBatches/UpdateBatch'));
const FillingBatchDetails = lazy(() => import('../Pages/FillingBatches/FillingBatchDetails'));
// import MaintenanceAssets from '../Pages/MaintenanceAssets/MaintenanceAssets';``
const LogMaintenance = lazy(() => import('../Pages/MaintenanceAssets/LogMaintenance'));
// import MaintenanceRecords from '../Pages/MaintenanceAssets/MaintenanceRecords';
const AddMaintenanceRecord = lazy(() => import('../Pages/MaintenanceAssets/AddMaintenanceRecord'));
const UpdateMaintenanceRecord = lazy(() => import('../Pages/MaintenanceAssets/UpdateMaintenanceRecord'));
const ViewMaintenanceRecord = lazy(() => import('../Pages/MaintenanceAssets/ViewMaintenanceRecord'));
const UpdateSupplier = lazy(() => import('../Pages/Suppliers/updateSupplier'));
const SupplierDetails = lazy(() => import('../Pages/Suppliers/SupplierDetails'));
const UpdateLpgReceipt = lazy(() => import('../Pages/LPGReceipts/updateLpgReceipt'));
const LpgReceiptDetails = lazy(() => import('../Pages/LPGReceipts/LpgReceiptDetails'));
// import Assets from '../Pages/Assets/Assets';
const AddAsset = lazy(() => import('../Pages/Assets/AddAsset'));
const UpdateAsset = lazy(() => import('../Pages/Assets/UpdateAsset'));
const ViewAsset = lazy(() => import('../Pages/Assets/ViewAsset'));
const AssetsTab = lazy(() => import('../Pages/Assets/AssetsTab'));
const PaymentDetails = lazy(() => import('../Pages/Payments/PaymentDetails'));

function PageRouter() {
  // Router container
  return (
    <div id="app-content" className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto pb-44">
      <Suspense fallback={<div className="flex min-h-[40vh] w-full items-center justify-center"><p className="text-sm text-slate-500">Loading page...</p></div>}>
      <Routes>
        {/* Public Route */}
        <Route path="/" element={<Login />} />
        {/* <Route path="/login" element={<Login />} /> */}
        <Route path="/Dashboard" element={<Dashboard />} />
        <Route path="/dashboard" element={<Navigate to="/Dashboard" replace />} />
        <Route path="/users-roles" element={<UsersRoles />} />
        <Route path="/users-roles/add-user" element={<AddUser />} />
        <Route path="/users-roles/add-role" element={<AddRole />} />
        <Route path="/users-roles/edit-role/:id" element={<UpdateRole />} />
        <Route path="/users-roles/edit/:id" element={<UpdateUser />} />
        <Route path="/users-roles/view/:id" element={<UserDetails />} />
        <Route path="/users-roles/view-role/:id" element={<RoleDetails />} />
        <Route path="/users-roles/Permissions" element={<RolePermissions />} />
        <Route path="/Events" element={<Events />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/reports/summary" element={<Summary />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/cylinders" element={<Cylinders />} />
        <Route path="/registration" element={<Registration />} />
        <Route path="/sales" element={<Sales />} />
        <Route path="/sales/add" element={<AddSales />} />
        <Route path="/sales/edit/:id" element={<UpdateSales />} />
        <Route path="/sales/view/:id" element={<ViewSales />} />
        <Route path="/sales/return" element={<CreateReturn />} />
        <Route path="/invoices" element={<Invoices />} />
        <Route path="/accounting" element={<Accounting />} />
        <Route path="/accounting/add" element={<AddAccount />} />
        <Route path="/accounting/edit/:id" element={<UpdateAccount />} />
        <Route path="/accounting/view/:id" element={<ViewAccount />} />
        <Route path="/accounting/details/:id" element={<AccountDetails />} />
        <Route path="/branches" element={<Branches />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/customers/add" element={<AddCustomers />} />
        <Route path="/customers/view/:id" element={<CustomerDetails />} />
        <Route path="/customers/edit/:id" element={<UpdateCustomer />} />
        <Route path="/suppliers" element={<Suppliers />} />
        <Route path="/suppliers/add" element={<AddSupplier />} />
        <Route path="/suppliers/view/:id" element={<SupplierDetails />} />
        <Route path="/suppliers/edit/:id" element={<UpdateSupplier />} />
        <Route path="/cylinder-types" element={<CylinderTypes />} />
        <Route path="/cylinders/add-type" element={<AddCylinderType />} />
        <Route
          path="/cylinders/edit-type/:id"
          element={<UpdateCylinderType />}
        />
        <Route path="/cylinders/view-type/:id" element={<ViewCylinderType />} />
        <Route path="/storage-tanks" element={<StorageTanks />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/inventory/add" element={<AddInventoryItem />} />
        <Route path="/inventory/edit/:id" element={<UpdateInventoryItem />} />
        <Route path="/inventory/view/:id" element={<ViewInventoryItem />} />
        <Route path="/lpg-receipts" element={<LpgReceipts />} />
        <Route path="/gas-leaks" element={<GasLeaks />} />
        <Route path="/gas-leaks/record" element={<RecordGasLeak />} />
        <Route path="/gas-leaks/edit/:id" element={<RecordGasLeak mode="update" />} />
        <Route path="/lpg-receipts/receive" element={<ReceiveLpg />} />
        <Route path="/lpg-receipts/view/:id" element={<LpgReceiptDetails />} />
        <Route path="/lpg-receipts/edit/:id" element={<UpdateLpgReceipt />} />
        <Route path="/employees" element={<Employees />} />
        <Route path="/employees/add" element={<AddEmployee />} />
        <Route path="/employees/edit/:id" element={<UpdateEmployee />} />
        <Route path="/employees/view/:id" element={<EmployeeDetails />} />
        <Route path="/expenses" element={<Expenses />} />
        <Route path="/expenses/add" element={<AddExpenses />} />
        <Route path="/expenses/edit/:id" element={<UpdateExpenses />} />
        <Route path="/expenses/view/:id" element={<ViewExpense />} />
        <Route path="/payments" element={<Payments />} />
        <Route path="/payments/add" element={<AddPayment />} />
        <Route path="/payments/view/:id" element={<PaymentDetails />} />
        <Route path="/audit-logs" element={<AuditLogs />} />
        <Route path="/server-logs" element={<ServerLogs />} />
        <Route path="/public/logs" element={<ServerLogs />} />
        <Route path="/gas-reserves" element={<GasReserves />} />
        <Route path="/gas-reserves/record" element={<RecordGasReserve />} />
        <Route path="/gas-reserves/edit/:id" element={<RecordGasReserve mode="update" />} />
        <Route path="/filling-batches" element={<FillingBatches />} />
        <Route path="/filling-batches/create" element={<CreateBatch />} />
        <Route
          path="/filling-batches/view/:id"
          element={<FillingBatchDetails />}
        />
        <Route path="/filling-batches/edit/:id" element={<UpdateBatch />} />

        {/* <Route path="/maintenance-assets" element={<MaintenanceAssets />} /> */}
        <Route path="/maintenance-assets/log" element={<LogMaintenance />} />
        {/* <Route path="/maintenance-records" element={<MaintenanceRecords />} /> */}
        <Route
          path="/maintenance-records/add"
          element={<AddMaintenanceRecord />}
        />
        <Route
          path="/maintenance-records/edit/:id"
          element={<UpdateMaintenanceRecord />}
        />
        <Route
          path="/maintenance-records/view/:id"
          element={<ViewMaintenanceRecord />}
        />
        <Route path="/assets" element={<AssetsTab />} />
        <Route path="/assets/add" element={<AddAsset />} />
        <Route path="/assets/edit/:id" element={<UpdateAsset />} />
        <Route path="/assets/view/:id" element={<ViewAsset />} />
      </Routes>
      </Suspense>
    </div>
  );
}

export default PageRouter;

// import React from 'react'
import { Route, Routes } from "react-router-dom";
import Dashboard from '../Pages/Dashboard/Dashboard';
import Events from '../Pages/Events/Events';
import Reports from '../Pages/Reports/Reports';
import Summary from '../Pages/Reports/Summary';
import Settings from '../Pages/Settings/Settings';
import Login from '../Pages/Login/Login';
import Cylinders from '../Pages/Cylinders/Cylinders';
import Registration from '../Pages/Registration/Registration';
import Sales from '../Pages/SaleReturnSale/Sales/Sales';
import AddSales from '../Pages/SaleReturnSale/Sales/AddSales';
import UpdateSales from '../Pages/SaleReturnSale/Sales/UpdateSales';
import ViewSales from '../Pages/SaleReturnSale/Sales/ViewSales';
import CreateReturn from '../Pages/SaleReturnSale/ReturnSales/CreateReturn';
import Invoices from '../Pages/Invoices/Invoices';
import Accounting from '../Pages/Accounting/Accounting';
import AddAccount from '../Pages/Accounting/AddAccount';
import UpdateAccount from '../Pages/Accounting/UpdateAccount';
import ViewAccount from '../Pages/Accounting/ViewAccount';
import AccountDetails from '../Pages/Accounting/AccountDetails';
import Branches from '../Pages/Branches/Branches';
import Notifications from '../Pages/Notifications/Notifications';
import UsersRoles from '../Pages/UsersRoles/UsersRoles';
import RolePermissions from '../Pages/UsersRoles/RolePermissions';
import AddUser from '../Pages/UsersRoles/AddUser';
import AddRole from '../Pages/UsersRoles/AddRole';
import UpdateRole from '../Pages/UsersRoles/UpdateRole';
import UpdateUser from '../Pages/UsersRoles/UpdateUser';
import UserDetails from '../Pages/UsersRoles/UserDetails';
import RoleDetails from '../Pages/UsersRoles/RoleDetails';
import Customers from '../Pages/Customers/Customers';
import AddCustomers from '../Pages/Customers/addCustomers';
import UpdateCustomer from '../Pages/Customers/updateCustomer';
import CustomerDetails from '../Pages/Customers/CustomerDetails';
import Suppliers from '../Pages/Suppliers/Suppliers';
import CylinderTypes from '../Pages/Cylinders/CylinderTypes';
import Employees from '../Pages/Employees/Employees';
import AuditLogs from '../Pages/AuditLogs/AuditLogs';
import ServerLogs from '../Pages/ServerLogs/ServerLogs';
import StorageTanks from '../Pages/StorageTanks/StorageTanks';
import Expenses from '../Pages/Expenses/Expenses';
import AddExpenses from '../Pages/Expenses/addExpenses';
import UpdateExpenses from '../Pages/Expenses/UpdateExpenses';
import ViewExpense from '../Pages/Expenses/ViewExpense';
import AddEmployee from '../Pages/Employees/addEmployee';
import UpdateEmployee from '../Pages/Employees/updateEmployee';
import EmployeeDetails from '../Pages/Employees/EmployeeDetails';
import AddSupplier from '../Pages/Suppliers/addSupplier';
import AddCylinderType from '../Pages/Cylinders/addCylinderType';
import UpdateCylinderType from '../Pages/Cylinders/updateCylinderType';
import ViewCylinderType from '../Pages/Cylinders/ViewCylinderType';
import Inventory from '../Pages/Inventory/inventory';
import AddInventoryItem from '../Pages/Inventory/AddInventoryItem';
import UpdateInventoryItem from '../Pages/Inventory/UpdateInventoryItem';
import ViewInventoryItem from '../Pages/Inventory/ViewInventoryItem';
import LpgReceipts from '../Pages/LPGReceipts/LpgReceipts';
import GasLeaks from '../Pages/GasLeaks/GasLeaks';
import RecordGasLeak from '../Pages/GasLeaks/RecordGasLeak';
import ReceiveLpg from '../Pages/LPGReceipts/ReceiveLpg';
import Payments from '../Pages/Payments/Payments';
import AddPayment from '../Pages/Payments/addPayment';
import GasReserves from '../Pages/GasReserves/GasReserves';
import RecordGasReserve from '../Pages/GasReserves/RecordGasReserve';
import FillingBatches from '../Pages/FillingBatches/FillingBatches';
import CreateBatch from '../Pages/FillingBatches/CreateBatch';
import UpdateBatch from '../Pages/FillingBatches/UpdateBatch';
import FillingBatchDetails from '../Pages/FillingBatches/FillingBatchDetails';
// import MaintenanceAssets from '../Pages/MaintenanceAssets/MaintenanceAssets';``
import LogMaintenance from '../Pages/MaintenanceAssets/LogMaintenance';
// import MaintenanceRecords from '../Pages/MaintenanceAssets/MaintenanceRecords';
import AddMaintenanceRecord from '../Pages/MaintenanceAssets/AddMaintenanceRecord';
import UpdateMaintenanceRecord from '../Pages/MaintenanceAssets/UpdateMaintenanceRecord';
import ViewMaintenanceRecord from '../Pages/MaintenanceAssets/ViewMaintenanceRecord';
import UpdateSupplier from '../Pages/Suppliers/updateSupplier';
import SupplierDetails from '../Pages/Suppliers/SupplierDetails';
import UpdateLpgReceipt from '../Pages/LPGReceipts/updateLpgReceipt';
import LpgReceiptDetails from '../Pages/LPGReceipts/LpgReceiptDetails';
// import Assets from '../Pages/Assets/Assets';
import AddAsset from '../Pages/Assets/AddAsset';
import UpdateAsset from '../Pages/Assets/UpdateAsset';
import ViewAsset from '../Pages/Assets/ViewAsset';
import AssetsTab from '../Pages/Assets/AssetsTab';
import PaymentDetails from '../Pages/Payments/PaymentDetails';

function PageRouter() {
  // Router container
  return (
    <div className="flex-1 overflow-y-auto pb-44">
      <Routes>
        {/* Public Route */}
        <Route path="/" element={<Login />} />
        {/* <Route path="/login" element={<Login />} /> */}
        <Route path="/Dashboard" element={<Dashboard />} />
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
    </div>
  );
}

export default PageRouter;
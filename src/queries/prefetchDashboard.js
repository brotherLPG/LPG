import { queryKeys } from './queryKeys'

import { getNotifications } from '../api/notificationApi.js'
import { getCustomers } from '../api/customers.api.js'
import { getSuppliers } from '../api/suppliers.api.js'
import { getCylinderTypes } from '../api/cylinderTypes.api.js'
import { getLpgReceipts } from '../api/lpgReceipts.api.js'
import { getUsers } from '../api/users.api.js'
import { getAuditLogs } from '../api/auditLogs.api.js'
import { getRoles } from '../api/roles.api.js'
import { getFillingBatches, getFillingBatchFormOptions } from '../api/fillingBatches.api.js'
import { getEmployees } from '../api/employees.api.js'
import { getPermissions } from '../api/permissions.api.js'
import { getCurrentUser } from '../api/auth.api.js'
import { getAccounts } from '../api/accounts.api.js'
import { DEFAULT_ACCOUNTS_LIST_PARAMS } from './accounts/accounts.queries.js'
import { getInventoryItems } from '../api/inventory.api.js'
import { getStorageTankDashboard } from '../api/storageTanks.api.js'
import { getSales } from '../api/sales.api.js'
import { getReturnSales } from '../api/returnsale.api.js'
import { getPayments } from '../api/payments.api.js'
import { DEFAULT_PAYMENTS_LIST_PARAMS } from './payments/payments.queries.js'
import { getAssets } from '../api/assets.api.js'
import { getMaintenanceRecords } from '../api/maintenanceRecords.api.js'
import { getExpenses } from '../api/expenses.api.js'
import {
  getInventoryAlerts,
  getOperationsOverview,
} from '../api/dashboard.api.js'
import {
  DEFAULT_INVENTORY_ALERTS_PARAMS,
  DEFAULT_OPERATIONS_PARAMS,
} from './dashboard/dashboard.queries.js'

export const prefetchDashboard = async queryClient => {
  await Promise.all([
    // ========================================
    // Operations Overview
    // ========================================

    ...[7, 30, 90].map((days) => queryClient.prefetchQuery({
      queryKey: queryKeys.dashboard.operations({ ...DEFAULT_OPERATIONS_PARAMS, days }),
      queryFn: () => getOperationsOverview({ ...DEFAULT_OPERATIONS_PARAMS, days }),
    })),

    // ========================================
    // Inventory Alerts
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.dashboard.inventoryAlerts(DEFAULT_INVENTORY_ALERTS_PARAMS),
      queryFn: () => getInventoryAlerts(DEFAULT_INVENTORY_ALERTS_PARAMS),
    }),

    // ========================================
    // Current User
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.auth.currentUser(),
      queryFn: getCurrentUser
    }),

    // ========================================
    // Notifications
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.notifications.list(1, 10),

      queryFn: () =>
        getNotifications({
          page: 1,
          limit: 10
        })
    }),

    // ========================================
    // Customers
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.customers.list({ search: "", isActive: undefined, page: 1, limit: 10 }),

      queryFn: () =>
        getCustomers({
          search: "",
          isActive: undefined,
          page: 1,
          limit: 10
        })
    }),

    // ========================================
    // Suppliers
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.suppliers.list({ search: "", isActive: undefined, page: 1, limit: 10 }),

      queryFn: () =>
        getSuppliers({
          search: "",
          isActive: undefined,
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // Cylinder Types
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.cylinderTypes.list({ search: "", isActive: undefined, page: 1, limit: 10 }),

      queryFn: () =>
        getCylinderTypes({
          search: "",
          isActive: undefined,
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // LPG Receipts
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.lpgReceipts.list({ search: "", page: 1, limit: 10 }),

      queryFn: () =>
        getLpgReceipts({
          search: "",
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // Users
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.users.list({
        search: "",
        role: undefined,
        status: undefined
      }),

      queryFn: () =>
        getUsers({
          search: "",
          role: undefined,
          status: undefined
        })
    }),

    // ========================================
    // Audit Logs
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.auditLogs.list({ page: 1, limit: 10 }),

      queryFn: () =>
        getAuditLogs({ page: 1, limit: 10 })
    }),

    // ========================================
    // Roles
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.roles.list(),

      queryFn: () =>
        getRoles({ search: "", page: 1, limit: 10 })
    }),

    // ========================================
    // Filling Batches
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.fillingBatches.formOptions(),
      queryFn: getFillingBatchFormOptions,
    }),

    queryClient.prefetchQuery({
      queryKey: queryKeys.fillingBatches.list({ search: "", page: 1, limit: 10 }),

      queryFn: () =>
        getFillingBatches({
          search: "",
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // Employees
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.employees.list({ search: undefined, employmentStatus: undefined, page: 1, limit: 10 }),

      queryFn: () =>
        getEmployees({
          search: undefined,
          employmentStatus: undefined,
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // Permissions
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.permissions.list(),

      queryFn: () =>
        getPermissions()
    }),

    // ========================================
    // Accounts
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.accounts.list(DEFAULT_ACCOUNTS_LIST_PARAMS),
      queryFn: () => getAccounts(DEFAULT_ACCOUNTS_LIST_PARAMS),
    }),

    // ========================================
    // Inventory
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.inventory.list({ search: "", page: 1, limit: 10 }),

      queryFn: () =>
        getInventoryItems({
          search: "",
          page: 1,
          limit: 10,
        })
    }),

    queryClient.prefetchQuery({
      queryKey: queryKeys.inventory.list({ search: "", page: 1, limit: 100 }),
      queryFn: () => getInventoryItems({ search: "", page: 1, limit: 100 }),
    }),

    // ========================================
    // Storage Tanks
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.storageTanks.dashboard(),

      queryFn: getStorageTankDashboard
    }),

    // ========================================
    // Sales
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.sales.list({ page: 1, limit: 10 }),

      queryFn: () =>
        getSales({
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // Return Sales
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.returnSales.list({ page: 1, limit: 10 }),

      queryFn: () =>
        getReturnSales({
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // Payments
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.payments.list(DEFAULT_PAYMENTS_LIST_PARAMS),
      queryFn: () => getPayments(DEFAULT_PAYMENTS_LIST_PARAMS),
      // staleTime: 5 * 60 * 1000,
    }),

    // ========================================
    // Assets
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.assets.list({
        search: undefined,
        assetCategory: undefined,
        locationName: undefined,
        assetStatus: undefined,
        page: 1,
        limit: 10,
      }),

      queryFn: () =>
        getAssets({
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // Maintenance Records
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.maintenanceRecords.list({
        search: undefined,
        maintenanceType: undefined,
        page: 1,
        limit: 10,
      }),

      queryFn: () =>
        getMaintenanceRecords({
          page: 1,
          limit: 10,
        })
    }),

    // ========================================
    // Expenses
    // ========================================

    queryClient.prefetchQuery({
      queryKey: queryKeys.expenses.list({ search: undefined, page: 1, limit: 10 }),

      queryFn: () =>
        getExpenses({
          search: undefined,
          page: 1,
          limit: 10,
        })
    }),
  ])
}

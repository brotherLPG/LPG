import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  useUpdateAccount,
  useGetAccountById,
  useAccountFormOptions,
} from "../../queries/accounts/accounts.queries";
import { useToast } from "../../utils/GlobalToast";
import SearchableCustomerSelect from "../../components/SearchableCustomerSelect";
import { AlertCircle, Loader } from "lucide-react";

function UpdateAccount() {
  const navigate = useNavigate();
  const { id } = useParams();
  const updateMutation = useUpdateAccount();
  const toast = useToast();

  const { data: formOptionsResponse, isLoading: optionsLoading } =
    useAccountFormOptions();
  const formOptions = formOptionsResponse?.data || {};
  const accountTypes = formOptions.accountTypes || [];
  const accountCategories = formOptions.accountCategories || [];
  const parentAccounts = (formOptions.parentAccounts || []).filter(
    (account) => account._id !== id
  );
  const statuses = formOptions.statuses || [];

  const accountTypeOptions = accountTypes.map((type) => ({
    _id: type.value,
    label: type.label,
  }));
  const accountCategoryOptions = accountCategories.map((category) => ({
    _id: category.value,
    label: category.label,
  }));

  // Fetch existing account data
  const { data: accountData, isLoading: isLoadingAccount } = useGetAccountById(id);

  const [formData, setFormData] = useState({
    accountName: "",
    accountType: "",
    accountCategory: "",
    parentAccountId: null,
    bankName: "",
    branchName: "",
    accountNumber: "",
    ibanOrSwift: "",
    openingBalanceAmount: "",
    openedAt: "",
    description: "",
    isActive: "active",
    allowManualEntries: true,
    isPrimary: false,
  });

  const [formErrors, setFormErrors] = useState({});

  // Populate form with existing data when account is loaded
  useEffect(() => {
    if (accountData?.data) {
      const account = accountData.data;
      setFormData({
        accountName: account.accountName || "",
        accountType: account.accountType || "",
        accountCategory: account.accountCategory || "",
        parentAccountId: account.parentAccountId?._id || account.parentAccountId || null,
        bankName: account.bankName || "",
        branchName: account.branchName || "",
        accountNumber: account.accountNumber || "",
        ibanOrSwift: account.ibanOrSwift || "",
        openingBalanceAmount: account.openingBalanceAmount || "",
        openedAt: account.openedAt ? account.openedAt.split('T')[0] : "",
        description: account.description || "",
        isActive: account.isActive ? "active" : "inactive",
        allowManualEntries: account.allowManualEntries ?? true,
        isPrimary: account.isPrimary ?? false,
      });
    }
  }, [accountData]);

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error for this field when user starts typing
    if (formErrors[field]) {
      setFormErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const validateForm = () => {
    const errors = {};
    if (formData.accountName.trim().length < 2) errors.accountName = "Account name must be at least 2 characters";
    if (!formData.accountType) errors.accountType = "Account type is required";
    if (!formData.accountCategory) errors.accountCategory = "Account category is required";
    if (formData.openingBalanceAmount && isNaN(formData.openingBalanceAmount)) {
      errors.openingBalanceAmount = "Opening balance must be a number";
    }
    
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) {
      return;
    }

    // Prepare data for API
    const submitData = {
      accountName: formData.accountName,
      accountType: formData.accountType,
      // accountCategory: formData.accountCategory,
      parentAccountId: formData.parentAccountId || null,
      // description: formData.description,
      // bankName: formData.bankName,
      // branchName: formData.branchName,
      // accountNumber: formData.accountNumber,
      // ibanOrSwift: formData.ibanOrSwift,
      openingBalanceAmount: formData.openingBalanceAmount ? parseFloat(formData.openingBalanceAmount) : 0,
      // openedAt: formData.openedAt || null,
      isActive: formData.isActive === "active",
      // allowManualEntries: formData.allowManualEntries,
      // isPrimary: formData.isPrimary,
    };

    updateMutation.mutate({ id, data: submitData }, {
      onSuccess: (response) => {
        toast.success(response.message || "Account updated successfully");
        navigate("/accounting");
      },
      onError: (error) => {
        toast.error(error?.response?.data?.message || error?.message || "Failed to update account");
      },
    });
  };

  if (isLoadingAccount) {
    return (
      <main className="min-h-full bg-[#F8FAFC] dark:bg-gray-950 p-4 sm:p-6 lg:p-8">
        <div className="flex items-center justify-center h-96">
          <div className="flex flex-col items-center gap-3">
            <Loader className="h-8 w-8 animate-spin text-slate-400 dark:text-gray-500" />
            <p className="text-sm text-slate-500 dark:text-gray-400">Loading account...</p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-full bg-[#F8FAFC] dark:bg-gray-950 p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <p className="text-xs mb-2">
          <span
            onClick={() => navigate("/dashboard")}
            className="cursor-pointer font-medium text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400 transition-colors duration-200"
          >
            Dashboard
          </span>{" "}
          <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
          <span
            onClick={() => navigate("/accounting")}
            className="cursor-pointer font-medium text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400 transition-colors duration-200"
          >
            Accounts
          </span>{" "}
          <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
          <span className="font-semibold text-slate-600 dark:text-gray-400">
            Update Account
          </span>
        </p>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">
          Update Account
        </h1>
        <p className="text-sm text-tertiary">
          Update the ledger account details
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 dark:border-gray-700 px-6 py-4 ">
            <h2 className="text-lg font-semibold text-slate-800 dark:text-gray-100">
              Account Details
            </h2>
          </div>
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Account Code
                </label>
                <input
                  type="text"
                  value={accountData?.data?.accountCode || ""}
                  disabled
                  placeholder="Auto-generated"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-200 dark:bg-gray-700 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Account Name{" "}
                  <span className="text-red-500 dark:text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={formData.accountName}
                  autoFocus
                  onChange={(e) => handleChange("accountName", e.target.value)}
                  placeholder="Enter account name"
                  className={`w-full rounded-md border ${
                    formErrors.accountName
                      ? "border-red-500"
                      : "border-slate-200 dark:border-gray-700"
                  } bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100`}
                />
                {formErrors.accountName && (
                  <p className="text-xs text-red-500 dark:text-red-400 mt-1 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" /> {formErrors.accountName}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Account Type{" "}
                  <span className="text-red-500 dark:text-red-400">*</span>
                </label>
                <SearchableCustomerSelect
                  customers={accountTypeOptions}
                  value={formData.accountType}
                  onChange={(option) =>
                    handleChange("accountType", option?._id || "")
                  }
                  disabled={optionsLoading}
                  error={!!formErrors.accountType}
                  placeholder={
                    optionsLoading ? "Loading..." : "Select account type"
                  }
                  getLabel={(option) => option.label}
                  getSearchText={(option) => option.label.toLowerCase()}
                  emptyText="No account type found"
                />
                {formErrors.accountType && (
                  <p className="text-xs text-red-500 dark:text-red-400 mt-1 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" /> {formErrors.accountType}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Account Category{" "}
                  <span className="text-red-500 dark:text-red-400">*</span>
                </label>
                <SearchableCustomerSelect
                  customers={accountCategoryOptions}
                  value={formData.accountCategory}
                  onChange={(option) =>
                    handleChange("accountCategory", option?._id || "")
                  }
                  disabled={optionsLoading}
                  error={!!formErrors.accountCategory}
                  placeholder={
                    optionsLoading ? "Loading..." : "Select category"
                  }
                  getLabel={(option) => option.label}
                  getSearchText={(option) => option.label.toLowerCase()}
                  emptyText="No category found"
                />
                {formErrors.accountCategory && (
                  <p className="text-xs text-red-500 dark:text-red-400 mt-1 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" />{" "}
                    {formErrors.accountCategory}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Parent Account
                </label>
                <SearchableCustomerSelect
                  customers={parentAccounts}
                  value={formData.parentAccountId}
                  onChange={(account) =>
                    handleChange("parentAccountId", account?._id || null)
                  }
                  disabled={optionsLoading}
                  placeholder={
                    optionsLoading ? "Loading..." : "Select parent account"
                  }
                  getLabel={(account) => account.label}
                  getSearchText={(account) =>
                    (account.label || "").toLowerCase()
                  }
                  emptyText="No parent account found"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Description
                </label>
                <textarea
                  rows="3"
                  value={formData.description}
                  onChange={(e) => handleChange("description", e.target.value)}
                  placeholder="Add a short description for this account"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100 resize-none"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden my-2">
          <div className="border-b border-slate-200 dark:border-gray-700 px-6 py-4 ">
            <h2 className="text-lg font-semibold text-slate-800 dark:text-gray-100">
              Opening Balance
            </h2>
          </div>
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Bank Name
                </label>
                <input
                  type="text"
                  value={formData.bankName}
                  onChange={(e) => handleChange("bankName", e.target.value)}
                  placeholder="Enter bank name"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Branch Name
                </label>
                <input
                  type="text"
                  value={formData.branchName}
                  onChange={(e) => handleChange("branchName", e.target.value)}
                  placeholder="Enter branch name"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Account Number
                </label>
                <input
                  type="text"
                  value={formData.accountNumber}
                  onChange={(e) =>
                    handleChange("accountNumber", e.target.value)
                  }
                  placeholder="Enter account number"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  IBAN / Swift Code
                </label>
                <input
                  type="text"
                  value={formData.ibanOrSwift}
                  onChange={(e) => handleChange("ibanOrSwift", e.target.value)}
                  placeholder="Enter IBAN or Swift"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Opening Balance
                </label>
                <input
                  type="number"
                  value={formData.openingBalanceAmount}
                  onChange={(e) =>
                    handleChange("openingBalanceAmount", e.target.value)
                  }
                  placeholder="0.00"
                  step="0.01"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
                {formErrors.openingBalanceAmount && (
                  <p className="text-xs text-red-500 dark:text-red-400 mt-1 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" />{" "}
                    {formErrors.openingBalanceAmount}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Date Opened
                </label>
                <input
                  type="date"
                  value={formData.openedAt}
                  onChange={(e) => handleChange("openedAt", e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden my-2">
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 p-4">
            <h2 className="mb-3 text-sm font-extrabold text-slate-700 dark:text-gray-300">
              Account Settings
            </h2>

            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Status
                </label>
                <select
                  value={formData.isActive}
                  onChange={(e) => handleChange("isActive", e.target.value)}
                  disabled={optionsLoading}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-slate-700 dark:text-gray-300 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100 dark:disabled:bg-gray-800 disabled:cursor-not-allowed"
                >
                  {optionsLoading && <option value="">Loading...</option>}
                  {statuses.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2">
                <span className="text-sm text-slate-700 dark:text-gray-300">
                  Allow manual entries
                </span>
                <button
                  type="button"
                  onClick={() =>
                    handleChange(
                      "allowManualEntries",
                      !formData.allowManualEntries,
                    )
                  }
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    formData.allowManualEntries
                      ? "bg-[#008951]"
                      : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white dark:bg-gray-900 transition-transform ${
                      formData.allowManualEntries
                        ? "translate-x-5"
                        : "translate-x-1"
                    }`}
                  />
                </button>
              </label>

              <label className="flex items-center justify-between gap-3 rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2">
                <span className="text-sm text-slate-700 dark:text-gray-300">
                  Primary Account
                </span>
                <button
                  type="button"
                  onClick={() => handleChange("isPrimary", !formData.isPrimary)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    formData.isPrimary ? "bg-[#008951]" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white dark:bg-gray-900 transition-transform ${
                      formData.isPrimary ? "translate-x-5" : "translate-x-1"
                    }`}
                  />
                </button>
              </label>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-6 py-4">
          <button
            type="button"
            onClick={() => navigate("/accounting")}
            disabled={updateMutation.isPending}
            className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2 text-sm font-medium text-slate-700 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={updateMutation.isPending || optionsLoading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#008951] px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-[#007545] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {updateMutation.isPending && (
              <Loader className="h-4 w-4 animate-spin" />
            )}
            {updateMutation.isPending ? "Updating..." : "Update Account"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default UpdateAccount;

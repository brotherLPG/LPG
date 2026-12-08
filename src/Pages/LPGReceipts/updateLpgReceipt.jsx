import { useEffect, useState, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, ChevronDown } from "lucide-react";
import { useToast } from "../../utils/GlobalToast";
import { useLpgReceiptById, useUpdateLpgReceipt } from "../../queries/lpgReceipts/lpgReceipts.queries";
import { useSuppliers } from "../../queries/suppliers/suppliers.queries";
import { useEmployees } from "../../queries/employees/employees.queries";
import SearchableCustomerSelect from "../../components/SearchableCustomerSelect";

const toDateTimeLocal = (value) => {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

function UpdateLpgReceipt() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const { data, isLoading: isFetching } = useLpgReceiptById(id);
  const updateMutation = useUpdateLpgReceipt();

  // Refs for required fields
  const supplierIdRef = useRef(null);
  const quantityRef = useRef(null);
  const truckRegRef = useRef(null);
  const supplierInvoiceRef = useRef(null);

  // Error states
  const [supplierIdError, setSupplierIdError] = useState("");
  const [quantityError, setQuantityError] = useState("");
  const [leakError, setLeakError] = useState("");
  const [truckRegError, setTruckRegError] = useState("");
  const [supplierInvoiceError, setSupplierInvoiceError] = useState("");

  const [supplierId, setSupplierId] = useState("");
  const [receivedByEmployeeId, setReceivedByEmployeeId] = useState("");
  const [storageTankId, setStorageTankId] = useState("");
  const [quantity, setQuantity] = useState(0);
  const [leak, setLeak] = useState("");
  const [rate, setRate] = useState(0);
  const [truckReg, setTruckReg] = useState("");
  const [supplierInvoice, setSupplierInvoice] = useState("");
  const [receivedAt, setReceivedAt] = useState("");
  const [remarks, setRemarks] = useState("");

  useEffect(() => {
    if (data?.data) {
      const s = data.data;
      setSupplierId(s.supplierId?._id || s.supplierId || s.supplier?._id || "");
      setStorageTankId(s.storageTankId?._id || "");
      setQuantity(s.receivedQuantityKg || 0);
      setLeak(s.leakQuantityKg ? String(s.leakQuantityKg) : "");
      setRate(s.purchaseRatePerKg || 0);
      setTruckReg(s.truckRegistrationNumber || "");
      setSupplierInvoice(s.supplierInvoiceNumber || "");
      setReceivedAt(toDateTimeLocal(s.receivedAt));
      setReceivedByEmployeeId(
        s.receivedByEmployeeId?._id || s.receivedByEmployeeId || s.receivedBy?._id || "",
      );
      
      setRemarks(s.remarks || "");
    }
  }, [data]);

  const clearError = (setErrorFn) => {
    setErrorFn("");
  };

  const validateForm = () => {
    let hasError = false;

    if (!supplierId) {
      setSupplierIdError("Supplier is required");
      supplierIdRef.current?.focus();
      hasError = true;
    } else {
      setSupplierIdError("");
    }

    if (!quantity || parseFloat(quantity) <= 0) {
      setQuantityError("Received quantity must be greater than 0");
      if (!hasError) quantityRef.current?.focus();
      hasError = true;
    } else {
      setQuantityError("");
    }

    const leakValue = leak === "" ? 0 : parseFloat(leak);
    if (leak !== "" && (!Number.isFinite(leakValue) || leakValue < 0)) {
      setLeakError("Leak quantity cannot be negative");
      hasError = true;
    } else if (parseFloat(quantity) > 0 && leakValue >= parseFloat(quantity)) {
      setLeakError("Leak must be less than the supplier quantity");
      hasError = true;
    } else {
      setLeakError("");
    }

    if (!truckReg.trim() || truckReg.trim().length < 3) {
      setTruckRegError("Truck registration must contain at least 3 characters");
      if (!hasError) truckRegRef.current?.focus();
      hasError = true;
    } else {
      setTruckRegError("");
    }

    if (!supplierInvoice.trim() || supplierInvoice.trim().length < 2) {
      setSupplierInvoiceError("Supplier invoice must contain at least 2 characters");
      if (!hasError) supplierInvoiceRef.current?.focus();
      hasError = true;
    } else {
      setSupplierInvoiceError("");
    }

    if (!receivedByEmployeeId) {
      toast.error("Select the employee who received this shipment.");
      hasError = true;
    }

    return !hasError;
  };

  const { data: suppliersData } = useSuppliers({ search: "", isActive: undefined, page: 1, limit: 100 });
  const suppliers = suppliersData?.data?.items || [];
  const receiptSupplier = data?.data?.supplierId;
  const receiptSupplierId = receiptSupplier?._id || receiptSupplier || data?.data?.supplier?._id || "";
  const receiptSupplierName =
    data?.data?.supplierName ||
    receiptSupplier?.supplierName ||
    data?.data?.supplier?.supplierName ||
    data?.data?.supplierCode ||
    "Selected Supplier";
  const supplierOptions = suppliers.some((supplier) => supplier._id === receiptSupplierId)
    ? suppliers
    : receiptSupplierId
      ? [{ _id: receiptSupplierId, supplierName: receiptSupplierName }, ...suppliers]
      : suppliers;
  const { data: employeesData } = useEmployees({ search: "", employmentStatus: "active", page: 1, limit: 100 });
  const employees = employeesData?.data?.items || [];

  // useEffect(() => {
  //   if (!supplierId && suppliers.length) {
  //     // if supplier not set from API, default to first
  //     setSupplierId(suppliers[0]._id);
  //   }
  // }, [suppliers]);

  // useEffect(() => {
  //   if (!receivedByEmployeeId && employees.length) {
  //     setReceivedByEmployeeId(employees[0]._id);
  //   }
  // }, [employees, receivedByEmployeeId]);

  if (isFetching) {
    return (
      <div className="p-8 flex items-center justify-center">
        <svg className="animate-spin h-6 w-6 text-slate-400 dark:text-gray-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
        </svg>
      </div>
    );
  }

  const handleSave = async () => {
    if (!validateForm()) {
      return;
    }

    const payload = {
      supplierId,
      receivedByEmployeeId,
      // storageTankId,
      receivedQuantityKg: parseFloat(quantity) || 0,
      leakQuantityKg: leak === "" ? 0 : parseFloat(leak) || 0,
      purchaseRatePerKg: parseFloat(rate) || 0,
      truckRegistrationNumber: truckReg,
      receivedAt: receivedAt
        ? new Date(receivedAt).toISOString()
        : new Date().toISOString(),
      supplierInvoiceNumber: supplierInvoice,
      remarks,
    };

    try {
      await updateMutation.mutateAsync({ id, data: payload });
      toast.success('LPG receipt updated successfully.');
      navigate('/lpg-receipts');
    } catch (err) {
       const firstError = err?.response?.data?.errors?.[0];
       const mainMessage = err?.response?.data?.message;
   const errorMessage = firstError
     ? `${firstError.path}: ${firstError.message}`
     : mainMessage || "Failed to update LPG receipt. Please try again.";
   toast.error(errorMessage);
    }
  };

  return (
    <main className="min-h-full bg-[#F8FAFC] dark:bg-gray-950 p-4 sm:p-6 lg:p-8">
      {/* Header */}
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
            onClick={() => navigate("/lpg-receipts")}
            className="cursor-pointer font-medium text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400 transition-colors duration-200"
          >
            LPG Receipts
          </span>{" "}
          <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
          <span className="font-semibold text-slate-600 dark:text-gray-400">Edit Receipt</span>
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">
          Edit LPG Receipt
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Shipment & Logistics Information
              </h2>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Receipt Number (Auto)
                </label>
                <input
                  type="text"
                  disabled
                  value={data?.data?.receiptNumber || ""}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 text-sm text-slate-500 dark:text-gray-400 outline-none cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Supplier <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <SearchableCustomerSelect
                  customers={supplierOptions}
                  value={supplierId}
                  onChange={(option) => {
                    setSupplierId(option?._id || "");
                    clearError(setSupplierIdError);
                  }}
                  triggerRef={supplierIdRef}
                  error={!!supplierIdError}
                  placeholder="Select Supplier"
                  getLabel={(s) => s.supplierName || s.supplierCode || s.name}
                  getSearchText={(s) =>
                    `${s.supplierName || ""} ${s.supplierCode || ""} ${s.name || ""}`.toLowerCase()
                  }
                  emptyText="No supplier found"
                />
                {supplierIdError && (
                  <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">{supplierIdError}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Truck Registration Number{" "}
                  <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <input
                  ref={truckRegRef}
                  type="text"
                  value={truckReg}
                  onChange={(e) => {
                    setTruckReg(e.target.value);
                    clearError(setTruckRegError);
                  }}
                  className={`w-full rounded-md border bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:ring-2 ${
                    truckRegError
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                  }`}
                />
                {truckRegError && (
                  <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">{truckRegError}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Supplier Invoice Number{" "}
                  <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <input
                  ref={supplierInvoiceRef}
                  type="text"
                  value={supplierInvoice}
                  onChange={(e) => {
                    setSupplierInvoice(e.target.value);
                    clearError(setSupplierInvoiceError);
                  }}
                  className={`w-full rounded-md border bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:ring-2 ${
                    supplierInvoiceError
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                  }`}
                />
                {supplierInvoiceError && (
                  <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">{supplierInvoiceError}</p>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Receiving Details & Storage Tank Routing
              </h2>
            </div>
            <div className="p-5 space-y-5">
              {/* <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Route to Storage Tank <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <div className="relative">
                  <select
                    value={storageTankId}
                    onChange={(e) => setStorageTankId(e.target.value)}
                    className="w-full appearance-none rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 pl-3 pr-10 py-2 text-sm text-slate-700 dark:text-gray-300 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="">Select Tank</option>
                    <option value="6a93dee2f8dc7b4205bdcb5f">
                      TNK-001 — Main Bulk (12,500 / 50,000 KG)
                    </option>
                  </select>
                </div>
              </div> */}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Received Quantity (KG){" "}
                    <span className="text-rose-500 dark:text-rose-400">*</span>
                  </label>
                  <input
                    ref={quantityRef}
                    type="number"
                    value={quantity}
                    onChange={(e) => {
                      setQuantity(e.target.value);
                      clearError(setQuantityError);
                    }}
                    className={`w-full rounded-md border bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:ring-2 ${
                      quantityError
                        ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                        : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                    }`}
                  />
                  {quantityError && (
                    <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">{quantityError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Leak (KG)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={leak}
                    onChange={(e) => {
                      setLeak(e.target.value);
                      clearError(setLeakError);
                    }}
                    placeholder="Leave empty if the tank did not leak"
                    className={`w-full rounded-md border bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:ring-2 ${
                      leakError
                        ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                        : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                    }`}
                  />
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-gray-400">
                    Gas lost while the tanker was unloading. A leak found days later is recorded under Gas Leaks.
                  </p>
                  {leakError && (
                    <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">{leakError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Purchase Rate per KG (Rs.){" "}
                  </label>
                  <input
                    type="number"
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Received By (Employee){" "}
                    
                  </label>
                  <SearchableCustomerSelect
                    customers={employees}
                    value={receivedByEmployeeId}
                    onChange={(option) => setReceivedByEmployeeId(option?._id || "")}
                    placeholder="Select Employee"
                    getLabel={(employee) => employee.fullName || employee.employeeCode}
                    getSearchText={(employee) =>
                      `${employee.fullName || ""} ${employee.employeeCode || ""}`.toLowerCase()
                    }
                    emptyText="No employee found"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Received At (Date & Time)
                  </label>
                  <input
                    type="datetime-local"
                    value={receivedAt}
                    onChange={(e) => setReceivedAt(e.target.value)}
                    className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-700 dark:text-gray-300 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Remarks / Quality Inspection Notes
                </label>
                <textarea
                  rows="2"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100 resize-none"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-1 space-y-6">
          <div className="rounded-2xl border-2 border-[#1a56db]/80 bg-white dark:bg-gray-900 p-5 shadow-sm">
            <h2 className="text-base font-bold text-[#1a56db] dark:text-blue-400 mb-4">
              LPG Transaction Summary
            </h2>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 dark:text-gray-400">
                  Supplier Quantity
                </span>
                <span className="font-bold text-slate-900 dark:text-gray-100">
                  {Number(quantity || 0).toLocaleString()} KG
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 dark:text-gray-400">Leak</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">
                  {Number(leak || 0).toLocaleString()} KG
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 dark:text-gray-400">Added to Tank</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">
                  {Math.max(0, Number(quantity || 0) - Number(leak || 0)).toLocaleString()} KG
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 dark:text-gray-400">
                  Decanting Rate / KG
                </span>
                <span className="font-bold text-slate-900 dark:text-gray-100">
                  Rs. {parseFloat(rate || 0).toFixed(2)}
                </span>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-gray-700 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700 dark:text-gray-300">
                Total Purchase Cost
              </span>
              <span className="text-2xl font-extrabold text-[#1a56db] dark:text-blue-400">
                Rs.{" "}
                {(Number(quantity || 0) * Number(rate || 0)).toLocaleString()}
              </span>
            </div>
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p className="text-xs font-medium leading-relaxed text-emerald-900 dark:text-emerald-500">
                The supplier bill stays on the full quantity. The tank is adjusted by supplier quantity minus leak.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 shadow-sm space-y-3">
            <button
              onClick={handleSave}
              disabled={updateMutation.isPending}
              className="w-full rounded-xl bg-[#00a862] py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#008951]"
            >
            {updateMutation.isPending ? "Saving..." : "Save Changes"}
            </button>
            <button
              onClick={() => navigate("/lpg-receipts")}
              className="w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-2.5 text-sm font-semibold text-slate-700 dark:text-gray-300 transition-all hover:bg-slate-50 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

export default UpdateLpgReceipt;

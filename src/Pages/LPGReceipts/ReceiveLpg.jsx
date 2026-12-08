import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, ChevronDown } from "lucide-react";
import { useToast } from "../../utils/GlobalToast";
import { useCreateLpgReceipt } from "../../queries/lpgReceipts/lpgReceipts.queries";
import { useSuppliers } from "../../queries/suppliers/suppliers.queries";
import { useEmployees } from "../../queries/employees/employees.queries";
import SearchableCustomerSelect from "../../components/SearchableCustomerSelect";

function ReceiveLpg() {
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState("");
  const [leak, setLeak] = useState("");
  const [rate, setRate] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [receivedByEmployeeId, setReceivedByEmployeeId] = useState("");
  const [storageTankId, setStorageTankId] = useState("");
  const [truckReg, setTruckReg] = useState("");
  const [supplierInvoice, setSupplierInvoice] = useState("");
  const [receivedAt, setReceivedAt] = useState("");
  const [remarks, setRemarks] = useState("");

  // Refs for required fields
  const supplierIdRef = useRef(null);
  const quantityRef = useRef(null);
  const truckRegRef = useRef(null);
  const supplierInvoiceRef = useRef(null);

  const handleKeyDown = (e, nextRef) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (nextRef && nextRef.current) {
        nextRef.current.focus();
      }
    }
  };

  // Error states
  const [supplierIdError, setSupplierIdError] = useState("");
  const [quantityError, setQuantityError] = useState("");
  const [leakError, setLeakError] = useState("");
  const [truckRegError, setTruckRegError] = useState("");
  const [supplierInvoiceError, setSupplierInvoiceError] = useState("");

  const toast = useToast();
  const createMutation = useCreateLpgReceipt();
  const { data: suppliersData } = useSuppliers({ search: "", isActive: undefined, page: 1, limit: 100 });
  const suppliers = suppliersData?.data?.items || [];
  const { data: employeesData } = useEmployees({ search: "", employmentStatus: "active", page: 1, limit: 100 });
  const employees = employeesData?.data?.items || [];

  // default to first supplier if none selected
  useEffect(() => {
    if (!supplierId && suppliers.length) setSupplierId(suppliers[0]._id);
  }, [suppliers]);

  useEffect(() => {
    if (!receivedByEmployeeId && employees.length) {
      setReceivedByEmployeeId(employees[0]._id);
    }
  }, [employees, receivedByEmployeeId]);
  
  const billedKg = parseFloat(quantity || 0) || 0;
  const leakKg = parseFloat(leak || 0) || 0;
  const netKg = Math.max(0, billedKg - leakKg);
  const totalCost = (billedKg * parseFloat(rate || 0)).toLocaleString();
  const formattedQuantity = billedKg.toLocaleString();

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

   const handleSubmit = async (e) => {
     e.preventDefault();

     if (!validateForm()) {
       return;
     }

 const payload = {
   supplierId,
   receivedByEmployeeId,
  //  storageTankId,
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
   await createMutation.mutateAsync(payload);
   toast.success("LPG receipt created successfully.");
   navigate("/lpg-receipts");
 } catch (err) {
   const firstError = err?.response?.data?.errors?.[0];
   const mainMessage = err?.response?.data?.message;
   const errorMessage = firstError
     ? `${firstError.path}: ${firstError.message}`
     : mainMessage || "Failed to create LPG receipt. Please try again.";
   toast.error(errorMessage);
 }
   };

  return (
    <main className="min-h-full bg-[#F8FAFC] dark:bg-gray-950 p-4 sm:p-6 lg:p-8">
      {/* Header & Breadcrumbs */}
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
          <span className="font-semibold text-slate-600 dark:text-gray-400">Receive LPG</span>
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">
          Receive LPG Shipment
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
          Record newly arrived bulk LPG tanker deliveries and update inventory ledgers
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (lg:col-span-2) */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Card 1: Shipment & Logistics Information */}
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
                  value="REC-2026-0089"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 text-sm text-slate-500 dark:text-gray-400 outline-none cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Supplier Dropdown <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <SearchableCustomerSelect
                  customers={suppliers}
                  value={supplierId}
                  onChange={(option) => {
                    setSupplierId(option?._id || "");
                    clearError(setSupplierIdError);
                  }}
                  onSelected={() => truckRegRef.current?.focus()}
                  triggerRef={supplierIdRef}
                  error={!!supplierIdError}
                  placeholder="Select Supplier"
                  getLabel={(s) => s.supplierName || s.name || s.supplierCode}
                  getSearchText={(s) =>
                    `${s.supplierName || ""} ${s.name || ""} ${s.supplierCode || ""}`.toLowerCase()
                  }
                  emptyText="No supplier found"
                />
                {supplierIdError && (
                  <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">{supplierIdError}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Truck Registration Number <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <input
                  ref={truckRegRef}
                  type="text"
                  // defaultValue="LEA-4521"
                  autoFocus
                  value={truckReg}
                  onChange={(e) => {
                    setTruckReg(e.target.value);
                    clearError(setTruckRegError);
                  }}
                  onKeyDown={(e) => handleKeyDown(e, supplierInvoiceRef)}
                  placeholder="LEA-4521"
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
                  Supplier Invoice Number <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <input
                  ref={supplierInvoiceRef}
                  type="text"
                  // defaultValue="PP-INV-88421"
                  placeholder="PP-INV-88421"
                  value={supplierInvoice}
                  onChange={(e) => {
                    setSupplierInvoice(e.target.value);
                    clearError(setSupplierInvoiceError);
                  }}
                  onKeyDown={(e) => handleKeyDown(e, quantityRef)}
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

          {/* Card 2: Receiving Details & Storage Tank Routing */}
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
                    <option value="6a93dee2f8dc7b4205bdcb5f">TNK-001 — Main Bulk (12,500 / 50,000 KG)</option>
                    <option value="6a93dee2f8dc7b4205bdcb60">TNK-002 — Secondary Bulk (0 / 50,000 KG)</option>
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-gray-500 pointer-events-none" />
                </div>
              </div> */}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Received Quantity (KG) <span className="text-rose-500 dark:text-rose-400">*</span>
                  </label>
                  <input
                    ref={quantityRef}
                    type="number"
                    value={quantity}
                    onChange={(e) => {
                      setQuantity(e.target.value);
                      clearError(setQuantityError);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSubmit(e);
                      }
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
                    Gas lost while the tanker was unloading. If the tank leaks days later, use Gas Leaks instead.
                  </p>
                  {leakError && (
                    <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">{leakError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Purchase Rate per KG (Rs.)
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
                    Received By (Employee)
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

        {/* Right Column (lg:col-span-1) */}
        <div className="lg:col-span-1 space-y-6">
          
          {/* Card 3: LPG Transaction Summary Card */}
          <div className="rounded-2xl border-2 border-[#1a56db]/80 bg-white dark:bg-gray-900 p-5 shadow-sm">
            <h2 className="text-base font-bold text-[#1a56db] dark:text-blue-400 mb-4">
              LPG Transaction Summary
            </h2>
            
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 dark:text-gray-400">Supplier Quantity</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">{formattedQuantity} KG</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 dark:text-gray-400">Leak</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">{leakKg.toLocaleString()} KG</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 dark:text-gray-400">Added to Tank</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">{netKg.toLocaleString()} KG</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-600 dark:text-gray-400">Decanting Rate / KG</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">Rs. {parseFloat(rate || 0).toFixed(2)}</span>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-gray-700 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700 dark:text-gray-300">Total Purchase Cost</span>
              <span className="text-2xl font-extrabold text-[#1a56db] dark:text-blue-400">Rs. {totalCost}</span>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 p-3">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <p className="text-xs font-medium leading-relaxed text-emerald-900 dark:text-emerald-700">
                The supplier bill stays on {formattedQuantity} KG. The tank gains {netKg.toLocaleString()} KG.
              </p>
            </div>
          </div>

          {/* Card 4: Actions Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5 shadow-sm space-y-3">
            <button
              onClick={handleSubmit}
              isloading={createMutation.isPending}
              className="w-full rounded-xl bg-[#00a862] py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#008951]"
            >
              {createMutation.isPending ? "Processing..." : "Confirm & Receive LPG"}
            </button>
            {/* <button
              onClick={() => navigate("/lpg-receipts")}
              className="w-full rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-2.5 text-sm font-semibold text-slate-700 dark:text-gray-300 transition-all hover:bg-slate-50 dark:hover:bg-gray-800"
            >
              Save as Draft
            </button> */}
            <div className="pt-1 text-center">
              <span
                onClick={() => navigate("/lpg-receipts")}
                className="cursor-pointer text-sm font-medium text-rose-500 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300"
              >
                Cancel
              </span>
            </div>
          </div>

        </div>
      </div>
    </main>
  );
}

export default ReceiveLpg;

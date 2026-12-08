import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useToast } from "../../utils/GlobalToast";
import { useCreateGasReserve, useGasReserveById, useGasReserveQuote, useUpdateGasReserve } from "../../queries/gasReserves/gasReserves.queries";
import { useStorageTankDashboard } from "../../queries/storageTanks/storageTanks.queries";

const todayInput = () => new Date().toISOString().slice(0, 10);

const formatRs = (value) => Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const toDateInput = (value) => {
  if (!value) return todayInput();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return todayInput();
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

function RecordGasReserve({ mode = "create" }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const isUpdate = mode === "update";
  const { data: tankData } = useStorageTankDashboard();
  const { data: existing, isLoading } = useGasReserveById(isUpdate ? id : null);
  const createMutation = useCreateGasReserve();
  const updateMutation = useUpdateGasReserve();

  const [reserveDate, setReserveDate] = useState(todayInput());
  const [quantity, setQuantity] = useState("");
  const [remarks, setRemarks] = useState("");
  const [quantityError, setQuantityError] = useState("");
  const [dateError, setDateError] = useState("");

  useEffect(() => {
    if (!existing?.data) return;
    setReserveDate(toDateInput(existing.data.reservedAt));
    setQuantity(existing.data.reserveQuantityKg != null ? String(existing.data.reserveQuantityKg) : "");
    setRemarks(existing.data.remarks || "");
  }, [existing]);

  const tankKg = Number(tankData?.data?.currentQuantityKg) || 0;
  const capacityKg = Number(tankData?.data?.capacityKg) || 0;
  const previousKg = isUpdate ? Number(existing?.data?.reserveQuantityKg) || 0 : 0;
  const reserveKg = Number(quantity) || 0;
  const tankAfter = tankKg - previousKg + reserveKg;
  const quoteParams = {
    reservedAt: reserveDate ? new Date(`${reserveDate}T12:00:00`).toISOString() : "",
    reserveQuantityKg: reserveKg,
    ignoreId: isUpdate ? id : undefined,
  };
  const { data: quoteData } = useGasReserveQuote(quoteParams);
  const quotedRate = Number(quoteData?.data?.costPerKg);
  const costPerKg = Number.isFinite(quotedRate) && quoteData?.data
    ? quotedRate
    : (Number(tankData?.data?.averageCostPerKg) || 0);
  const quotedValue = Number(quoteData?.data?.valueAmount);
  const valueAmount = Number.isFinite(quotedValue) && quoteData?.data
    ? quotedValue
    : Math.round((reserveKg * costPerKg + Number.EPSILON) * 100) / 100;

  const handleSave = async (event) => {
    event.preventDefault();
    let hasError = false;
    if (!reserveDate || reserveDate > todayInput()) {
      setDateError("Use the day the extra gas was added. A future date is not allowed.");
      hasError = true;
    } else {
      setDateError("");
    }
    if (!(reserveKg > 0)) {
      setQuantityError("Reserve quantity must be greater than 0");
      hasError = true;
    } else if (capacityKg > 0 && tankAfter > capacityKg + 0.001) {
      setQuantityError("Reserve quantity is greater than the space left in the tank");
      hasError = true;
    } else {
      setQuantityError("");
    }
    if (hasError) return;

    const payload = {
      reserveQuantityKg: reserveKg,
      reservedAt: new Date(`${reserveDate}T12:00:00`).toISOString(),
      remarks: remarks.trim(),
    };

    try {
      if (isUpdate) {
        await updateMutation.mutateAsync({ id, data: payload });
        toast.success("Reserve gas updated. The tank now includes this quantity.");
      } else {
        await createMutation.mutateAsync(payload);
        toast.success("Reserve gas recorded. The tank has been increased.");
      }
      navigate("/gas-reserves");
    } catch (err) {
      const message = err?.response?.data?.message || "Failed to save the reserve gas.";
      toast.error(message);
    }
  };

  if (isUpdate && isLoading) {
    return <main className="min-h-full bg-slate-50 p-8 text-sm text-slate-500 dark:bg-gray-950 dark:text-gray-400">Loading reserve gas...</main>;
  }

  return (
    <main className="min-h-full bg-[#F8FAFC] p-4 dark:bg-gray-950 sm:p-6 lg:p-8">
      <div className="mb-6">
        <p className="mb-2 text-xs">
          <button type="button" onClick={() => navigate("/dashboard")} className="font-medium text-slate-400 hover:text-slate-600 dark:text-gray-500">Dashboard</button>
          <span className="px-1 text-slate-400">/</span>
          <button type="button" onClick={() => navigate("/gas-reserves")} className="font-medium text-slate-400 hover:text-slate-600 dark:text-gray-500">Reserve Gas</button>
          <span className="px-1 text-slate-400">/</span>
          <span className="font-semibold text-slate-600 dark:text-gray-400">{isUpdate ? "Edit reserve" : "Record reserve"}</span>
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">
          {isUpdate ? "Edit reserve gas" : "Record reserve gas"}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
          Extra kilograms added into the tank. This increases the tank. A gas leak is the opposite: it decreases the tank. The supplier bill does not change.
        </p>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900 lg:col-span-2">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-gray-300">
                Reserve date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                max={todayInput()}
                value={reserveDate}
                onChange={(event) => {
                  setReserveDate(event.target.value);
                  setDateError("");
                }}
                className={`w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 dark:bg-gray-900 dark:text-gray-100 ${
                  dateError ? "border-rose-400 focus:border-rose-500" : "border-slate-200 focus:border-amber-500 dark:border-gray-700"
                }`}
              />
              <p className="mt-1.5 text-xs text-slate-500 dark:text-gray-400">You can pick a day that has already passed.</p>
              {dateError ? <p className="mt-1.5 text-xs text-rose-500">{dateError}</p> : null}
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-gray-300">
                Reserve gas (KG) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={quantity}
                onChange={(event) => {
                  setQuantity(event.target.value);
                  setQuantityError("");
                }}
                placeholder="Extra kilograms added to the tank"
                className={`w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 dark:bg-gray-900 dark:text-gray-100 ${
                  quantityError ? "border-rose-400 focus:border-rose-500" : "border-slate-200 focus:border-amber-500 dark:border-gray-700"
                }`}
              />
              {quantityError ? <p className="mt-1.5 text-xs text-rose-500">{quantityError}</p> : null}
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-gray-300">Note</label>
              <textarea
                rows="3"
                value={remarks}
                onChange={(event) => setRemarks(event.target.value)}
                placeholder="Where the extra gas came from"
                className="w-full resize-none rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-2 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border-2 border-amber-200 bg-white p-5 shadow-sm dark:border-amber-900 dark:bg-gray-900">
            <h2 className="mb-4 text-base font-bold text-amber-800 dark:text-amber-300">Tank after this reserve</h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-gray-400">Gas in tank now</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">{tankKg.toLocaleString()} KG</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-gray-400">This reserve</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">{reserveKg.toLocaleString()} KG</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-gray-400">Price per kg</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">Rs {formatRs(costPerKg)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-gray-400">Value</span>
                <span className="font-bold text-amber-800 dark:text-amber-300">Rs {formatRs(valueAmount)}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-gray-400">
                This adds gas at the purchase price. A leak removes gas and reduces profit. Reserve gas does not.
              </p>
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-gray-700">
                <span className="font-semibold text-slate-700 dark:text-gray-300">Tank after save</span>
                <span className="text-xl font-extrabold text-amber-800 dark:text-amber-300">
                  {Math.max(0, tankAfter).toLocaleString()} KG
                </span>
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={createMutation.isPending || updateMutation.isPending}
            className="w-full rounded-xl bg-amber-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
          >
            {createMutation.isPending || updateMutation.isPending ? "Saving..." : isUpdate ? "Update reserve gas" : "Save reserve gas"}
          </button>
          <button type="button" onClick={() => navigate("/gas-reserves")} className="w-full text-sm font-medium text-slate-500 hover:text-slate-700 dark:text-gray-400">
            Cancel
          </button>
        </div>
      </form>
    </main>
  );
}

export default RecordGasReserve;

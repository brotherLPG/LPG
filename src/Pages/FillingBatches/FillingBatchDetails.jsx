import { ArrowLeft, Pencil } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { useFillingBatchById } from "../../queries/fillingBatches/fillingBatches.queries";
import { usePermissions } from "../../contexts/PermissionContext";

function DetailItem({ label, value }) {
    return (
        <div>
            <dt className="text-xs font-semibold text-slate-400 dark:text-gray-500">{label}</dt>
            <dd className="mt-1 wrap-break-word text-sm text-slate-700 dark:text-gray-300">{value || "-"}</dd>
        </div>
    );
}

function formatDate(value) {
    if (!value) return "-";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function FillingBatchDetails() {
    const navigate = useNavigate();
    const { can } = usePermissions();
    const { id } = useParams();
    const { data, isLoading, error } = useFillingBatchById(id);
    const batch = data?.data;

    if (isLoading) {
        return <main className="flex min-h-full items-center justify-center bg-slate-50 dark:bg-gray-800 p-8 text-sm text-slate-500 dark:text-gray-400">Loading filling batch...</main>;
    }

    if (error || !batch) {
        return (
            <main className="flex min-h-full flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-gray-800 p-8 text-sm text-red-500 dark:text-red-400">
                <p>Unable to load filling batch.</p>
                <button type="button" onClick={() => navigate("/filling-batches")} className="inline-flex items-center gap-2 rounded-md bg-white dark:bg-gray-900 px-3 py-2 font-semibold text-slate-600 dark:text-gray-400 shadow-sm">
                    <ArrowLeft className="h-4 w-4" /> Back to Filling Batches
                </button>
            </main>
        );
    }

    const tank = batch.storageTankId;
    const cylinderType = batch.cylinderTypeId || batch.cylinderType;
    const operator = batch.operatorEmployeeId || batch.operator;
    const createdBy = batch.createdByUserId;
    const statusLabel = batch.batchStatusLabel || batch.batchStatus || "Pending";
    const status = String(batch.batchStatus || "pending").toLowerCase();
    const statusStyles = {
        completed: "bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900",
        "in-progress": "bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900",
        pending: "bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900",
    };

    return (
        <main className="min-h-full bg-slate-50 dark:bg-gray-800 p-4 sm:p-6 lg:p-8">
            <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
                <div>
                    <p className="text-xs">
                        <button type="button" onClick={() => navigate("/dashboard")} className="font-medium text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400">Dashboard</button>
                        <span className="px-1 text-slate-400 dark:text-gray-500">/</span>
                        <button type="button" onClick={() => navigate("/filling-batches")} className="font-medium text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400">Filling Batches</button>
                        <span className="px-1 text-slate-400 dark:text-gray-500">/</span>
                        <span className="font-semibold text-slate-600 dark:text-gray-400">Batch Details</span>
                    </p>
                    <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">{batch.batchNumber || "Filling Batch"}</h1>
                    <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">Details of this LPG cylinder filling run</p>
                </div>
                {can("filling-batches", "update") && (
                <button type="button" onClick={() => navigate(`/filling-batches/edit/${batch._id}`)} className="inline-flex items-center gap-2 rounded-md bg-[#008951] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700">
                    <Pencil className="h-4 w-4" /> Edit Batch
                </button>
                )}
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
                <section className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
                    <h2 className="border-b border-slate-100 dark:border-gray-800 px-4 py-3 text-base font-bold text-slate-800 dark:text-gray-100">Batch Information</h2>
                    <dl className="grid gap-5 p-5 sm:grid-cols-2">
                        <DetailItem label="Batch Number" value={batch.batchNumber} />
                        <div>
                            <dt className="text-xs font-semibold text-slate-400 dark:text-gray-500">Status</dt>
                            <dd className="mt-1"><span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyles[status] || "border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 text-slate-600 dark:text-gray-400"}`}>{statusLabel}</span></dd>
                        </div>
                        <DetailItem label="Filling Date" value={formatDate(batch.fillingDate)} />
                        <DetailItem label="Source Tank" value={batch.sourceTankName || tank?.displayName || tank?.tankName} />
                        <DetailItem label="Operator" value={batch.operatorName || operator?.fullName || operator?.employeeCode} />
                        <DetailItem label="Created By" value={createdBy?.fullName || createdBy?.name || createdBy?.username || createdBy?.email || createdBy?._id || createdBy} />
                    </dl>
                </section>

                <section className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
                    <h2 className="border-b border-slate-100 dark:border-gray-800 px-4 py-3 text-base font-bold text-slate-800 dark:text-gray-100">Filling Details</h2>
                    <div className="p-5">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead>
                                    <tr className="text-xs font-semibold text-slate-400 dark:text-gray-500">
                                        <th className="pb-2 pr-3 font-semibold">Cylinder Type</th>
                                        <th className="pb-2 pr-3 font-semibold">Qty</th>
                                        <th className="pb-2 pr-3 font-semibold">Fill / Cyl</th>
                                        <th className="pb-2 pr-3 font-semibold">Residual</th>
                                        <th className="pb-2 pr-3 font-semibold">Reserve</th>
                                        <th className="pb-2 font-semibold">LPG Used</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {(Array.isArray(batch.lines) && batch.lines.length ? batch.lines : [{
                                        cylinderTypeName: batch.cylinderTypeName || cylinderType?.typeName,
                                        cylinderCount: batch.cylinderCount,
                                        targetFillWeightKg: batch.targetFillWeightKg,
                                        residualRecoveredKg: batch.residualRecoveredKg,
                                        reserveGasKg: batch.reserveGasKg,
                                        actualLpgUsedKg: batch.actualLpgUsedKg,
                                    }]).map((line, index) => (
                                        <tr key={`${line.cylinderTypeId || index}`} className="border-t border-slate-100 dark:border-gray-800 text-slate-700 dark:text-gray-300">
                                            <td className="py-2 pr-3">{line.cylinderTypeName || line.cylinderType?.typeName || "-"}</td>
                                            <td className="py-2 pr-3">{Number(line.cylinderCount || 0).toLocaleString()}</td>
                                            <td className="py-2 pr-3">{Number(line.targetFillWeightKg || 0).toLocaleString()} KG</td>
                                            <td className="py-2 pr-3">{Number(line.residualRecoveredKg || 0).toLocaleString()} KG</td>
                                            <td className="py-2 pr-3">{Number(line.reserveGasKg || 0).toLocaleString()} KG</td>
                                            <td className="py-2">{Number(line.actualLpgUsedKg || 0).toLocaleString()} KG</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <dl className="mt-4 grid gap-5 border-t border-slate-100 dark:border-gray-800 pt-4 sm:grid-cols-3">
                            <DetailItem label="Total Cylinders" value={batch.cylinderCount ? `${Number(batch.cylinderCount).toLocaleString()} Cylinders` : undefined} />
                            <DetailItem label="Residual Recovered" value={`${Number(batch.residualRecoveredKg || 0).toLocaleString()} KG`} />
                            <DetailItem label="Reserve Gas" value={`${Number(batch.reserveGasKg || 0).toLocaleString()} KG`} />
                            <DetailItem label="Actual LPG Used" value={batch.actualLpgUsedKg != null ? `${Number(batch.actualLpgUsedKg).toLocaleString()} KG` : undefined} />
                        </dl>
                    </div>
                </section>

                <section className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm lg:col-span-2">
                    <h2 className="border-b border-slate-100 dark:border-gray-800 px-4 py-3 text-base font-bold text-slate-800 dark:text-gray-100">Remarks</h2>
                    <p className="p-5 text-sm text-slate-700 dark:text-gray-300">{batch.remarks || "-"}</p>
                </section>
            </div>
        </main>
    );
}

export default FillingBatchDetails;

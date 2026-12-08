import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import {
  createGasReserve,
  getGasReserveById,
  getGasReserveQuote,
  getGasReserves,
  updateGasReserve,
} from "../../api/gasReserves.api";

export const useGasReserves = (params) => {
  return useQuery({
    queryKey: queryKeys.gasReserves.list(params),
    queryFn: () => getGasReserves(params),
  });
};

export const useGasReserveQuote = (params) => {
  return useQuery({
    queryKey: [...queryKeys.gasReserves.all, "quote", params],
    queryFn: () => getGasReserveQuote(params),
    enabled: Boolean(params?.reservedAt),
  });
};

export const useGasReserveById = (id) => {
  return useQuery({
    queryKey: queryKeys.gasReserves.detail(id),
    queryFn: () => getGasReserveById(id),
    enabled: !!id,
  });
};

const refreshReserve = (queryClient) => {
  queryClient.invalidateQueries({ queryKey: queryKeys.gasReserves.all });
  queryClient.invalidateQueries({ queryKey: queryKeys.storageTanks.all });
  queryClient.invalidateQueries({ queryKey: ["reports", "summary"] });
};

export const useCreateGasReserve = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createGasReserve,
    onSuccess: () => refreshReserve(queryClient),
  });
};

export const useUpdateGasReserve = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => updateGasReserve(id, data),
    onSuccess: () => refreshReserve(queryClient),
  });
};

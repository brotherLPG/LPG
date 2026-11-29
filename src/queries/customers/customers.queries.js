import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import {
  getCustomers,
  deleteCustomer,
  createCustomer,
  updateCustomer,
  getCustomerById,
  getCustomerLedger,
  getCustomerSalesHistory,
  getCustomerPaymentHistory,
} from "../../api/customers.api";

export const useCustomers = (params) => {
  return useQuery({
    queryKey: queryKeys.customers.list(params),
    queryFn: () => getCustomers(params),
  });
};

export const useCustomerById = (id) => {
  return useQuery({
    queryKey: queryKeys.customers.detail(id),
    queryFn: () => getCustomerById(id),
    enabled: !!id,
  });
};

export const useCustomerLedger = (id) => {
  return useQuery({
    queryKey: queryKeys.customers.ledger(id),
    queryFn: () => getCustomerLedger(id),
    enabled: !!id,
  });
};

export const useCustomerSalesHistory = (id, params) => {
  return useQuery({
    queryKey: queryKeys.customers.salesHistory(id, params),
    queryFn: () => getCustomerSalesHistory(id, params),
    enabled: !!id,
    placeholderData: keepPreviousData,
  });
};

export const useCustomerPaymentHistory = (id, params) => {
  return useQuery({
    queryKey: queryKeys.customers.paymentHistory(id, params),
    queryFn: () => getCustomerPaymentHistory(id, params),
    enabled: !!id,
    placeholderData: keepPreviousData,
  });
};

export const useDeleteCustomer = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteCustomer,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.sales.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.returnSales.all });
    },
  });
};

export const useCreateCustomer = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createCustomer,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.sales.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.returnSales.all });
    },
  });
};

export const useUpdateCustomer = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }) => updateCustomer(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.payments.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.sales.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.returnSales.all });
    },
  });
};

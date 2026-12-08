import api from './axios'

export const getBusinessSummary = async (params = {}) => {
  const response = await api.get('/reports/summary', { params })
  return response.data
}

export const getSummaryTransactions = async (params = {}) => {
  const response = await api.get('/reports/summary/transactions', { params })
  return response.data
}

import api from './axios'

export const loginUser = async data => {
  const response = await api.post('/auth/login', data)

  return response.data
}

export const getCurrentUser = async ({ authCheck = false } = {}) => {
  const refreshToken = localStorage.getItem('refreshToken')
  const response = await api.get('/auth/me', {
    data: { refreshToken },
    authCheck,
  })

  return response.data
}

export const changePassword = async data => {
  const response = await api.patch('/auth/password', data)

  return response.data
}

export const API_BASE = import.meta.env.DEV ? 'https://mems.tonightisthenight.ru/api' : '/api'
export const TOKEN_KEY = 'work_schedule_token'

async function request(method, path, body) {
  const token = localStorage.getItem(TOKEN_KEY) || ''
  const headers = {}
  if (token) headers['Authorization'] = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  })

  if (res.status === 401 && path !== '/login') {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem('work_schedule_user')
    window.location.reload()
    throw new Error('Сессия истекла, войдите снова')
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.error || `Ошибка сервера (${res.status})`)
  }
  return data
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  del: (path) => request('DELETE', path)
}
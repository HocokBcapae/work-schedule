import { ref } from 'vue'
import { api, TOKEN_KEY } from '../lib/api'
import { loadInitialData, initRealtime } from './schedule'

const STORAGE_KEY = 'work_schedule_user'

function loadSavedUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const token = localStorage.getItem(TOKEN_KEY)
    return (raw && token) ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export const currentUser = ref(loadSavedUser())

export async function loginByPasscode(passcode) {
  const code = String(passcode || '').trim()
  if (!code) return { success: false, error: 'Введите пин-код или пароль' }

  try {
    const { user: data, token } = await api.post('/login', { passcode: code })

    const userObj = {
      id: String(data.id),
      name: data.name,
      role: data.role,
      color: data.color || 'bg-zinc-700',
      salaryType: data.salary_type || 'fixed',
      isFiveTwo: Boolean(data.is_five_two),
      baseSalary: Number(data.base_salary) || 0,
      standardHours: Number(data.standard_hours) || 195,
      hourlyRate: Number(data.hourly_rate) || 300
    }

    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(userObj))
    currentUser.value = userObj

    await loadInitialData()
    initRealtime()

    return { success: true, user: userObj }
  } catch (err) {
    return { success: false, error: err.message }
  }
}

export function logout() {
  currentUser.value = null
  localStorage.removeItem(STORAGE_KEY)
  localStorage.removeItem(TOKEN_KEY)
}
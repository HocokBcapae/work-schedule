import { ref } from 'vue'
import dayjs from 'dayjs'
import { api, API_BASE } from '../lib/api'

export const WORKERS = ref([])
export const shifts = ref([])
export const wishes = ref([])
export const swapRequests = ref([])
export const isLoading = ref(false)

let eventSource = null

// Загрузка всех данных одним быстрым запросом с твоего VPS
export async function loadInitialData() {
  isLoading.value = true
  try {
    const data = await api.get('/data')

    WORKERS.value = (data.users || []).map(u => ({
      id: String(u.id),
      name: u.name,
      role: u.role,
      color: u.color || 'bg-zinc-700',
      passcode: u.passcode,
      sortOrder: u.sort_order ?? 0,
      salaryType: u.salary_type || 'fixed',
      isFiveTwo: Boolean(u.is_five_two),
      baseSalary: Number(u.base_salary) || 0,
      standardHours: Number(u.standard_hours) || 195,
      hourlyRate: Number(u.hourly_rate) || 300,
    }))

    shifts.value = (data.shifts || []).map(s => ({
      id: String(s.id),
      userId: String(s.user_id),
      date: s.date,
      time: s.time || '10:00–20:00',
      hours: (s.hours !== null && s.hours !== undefined) ? Number(s.hours) : 10,
      shiftType: s.shift_type || 'main'
    }))

    wishes.value = (data.wishes || []).map(w => ({
      id: String(w.id),
      userId: String(w.user_id),
      date: w.date,
      type: w.type
    }))

    swapRequests.value = (data.swap_requests || []).map(sw => ({
      id: String(sw.id),
      fromUserId: String(sw.from_user_id),
      fromShiftId: String(sw.from_shift_id),
      targetUserId: String(sw.target_user_id),
      status: sw.status,
      date: sw.date,
      time: sw.time
    }))
  } catch (err) {
    console.error('Ошибка loadInitialData:', err)
  } finally {
    isLoading.value = false
  }
}

// Автообновление (Realtime через SSE)
export function initRealtime() {
  if (eventSource) eventSource.close()
  const token = localStorage.getItem('work_schedule_token') || ''
  if (!token) return
  eventSource = new EventSource(`${API_BASE}/events?token=${encodeURIComponent(token)}`)
  eventSource.onmessage = (e) => {
    if (e.data === 'update') loadInitialData()
  }
}

export function getShift(userId, dateStr) {
  return shifts.value.find(s => String(s.userId) === String(userId) && s.date === dateStr)
}

export function hasDayOffWish(userId, dateStr) {
  return wishes.value.some(w => String(w.userId) === String(userId) && w.date === dateStr && w.type === 'day_off')
}

export async function cycleShift(userId, dateStr, hours = 10, time = '10:00–20:00') {
  const existing = getShift(userId, dateStr)

  if (!existing) {
    const newId = 's_' + Date.now() + Math.random().toString(36).substring(2, 7)
    const newShift = { id: newId, userId: String(userId), date: dateStr, time, hours, shiftType: 'main' }
    shifts.value.push(newShift)

    try {
      await api.post('/shifts', { id: newId, user_id: userId, date: dateStr, time, hours, shift_type: 'main' })
    } catch (err) {
      shifts.value = shifts.value.filter(s => s.id !== newId)
      alert('Ошибка сохранения смены: ' + err.message)
    }
  } else if (existing.shiftType === 'main') {
    existing.shiftType = 'koper'
    try {
      await api.put(`/shifts/${encodeURIComponent(existing.id)}`, { shift_type: 'koper' })
    } catch (err) {
      existing.shiftType = 'main'
      alert('Ошибка смены типа: ' + err.message)
    }
  } else {
    const prevShift = { ...existing }
    shifts.value = shifts.value.filter(s => s.id !== existing.id)
    try {
      await api.del(`/shifts/${encodeURIComponent(prevShift.id)}`)
    } catch (err) {
      shifts.value.push(prevShift)
      alert('Ошибка удаления: ' + err.message)
    }
  }
}

export async function updateShiftDetails(shiftId, { time, hours, shiftType }) {
  const shift = shifts.value.find(s => s.id === shiftId)
  if (!shift) return

  const prev = { ...shift }
  if (time !== undefined) shift.time = time
  if (hours !== undefined) shift.hours = Number(hours)
  if (shiftType !== undefined) shift.shiftType = shiftType

  try {
    await api.put(`/shifts/${encodeURIComponent(shiftId)}`, {
      time: shift.time,
      hours: shift.hours,
      shift_type: shift.shiftType
    })
  } catch (err) {
    Object.assign(shift, prev)
    alert('Не удалось сохранить: ' + err.message)
  }
}

export async function deleteShiftById(shiftId) {
  const prevShift = shifts.value.find(s => s.id === shiftId)
  shifts.value = shifts.value.filter(s => s.id !== shiftId)
  try {
    await api.del(`/shifts/${encodeURIComponent(shiftId)}`)
  } catch (err) {
    if (prevShift) shifts.value.push(prevShift)
    alert('Ошибка удаления: ' + err.message)
  }
}

export async function moveOrSwapShift(fromUserId, fromDate, toUserId, toDate) {
  if (String(fromUserId) === String(toUserId) && fromDate === toDate) return
  const shiftA = getShift(fromUserId, fromDate)
  if (!shiftA) return
  const shiftB = getShift(toUserId, toDate)

  if (shiftB) {
    shiftB.userId = String(fromUserId)
    shiftB.date = fromDate
  }
  shiftA.userId = String(toUserId)
  shiftA.date = toDate

  try {
    const reqs = [api.put(`/shifts/${encodeURIComponent(shiftA.id)}`, { user_id: toUserId, date: toDate })]
    if (shiftB) reqs.push(api.put(`/shifts/${encodeURIComponent(shiftB.id)}`, { user_id: fromUserId, date: fromDate }))
    await Promise.all(reqs)
  } catch (err) {
    console.error('Ошибка переноса:', err)
    await loadInitialData()
  }
}

export async function updateWorkersOrder(newOrderedWorkers) {
  WORKERS.value = newOrderedWorkers
  const order = newOrderedWorkers.map((w, index) => ({ id: w.id, sort_order: index }))
  try {
    await api.post('/users/reorder', { order })
  } catch (err) {
    console.error('Ошибка сортировки:', err)
    await loadInitialData()
  }
}

export async function toggleWish(userId, dateStr) {
  const existing = wishes.value.find(w => String(w.userId) === String(userId) && w.date === dateStr)
  if (existing) {
    wishes.value = wishes.value.filter(w => w.id !== existing.id)
    try {
      await api.del(`/wishes/${encodeURIComponent(existing.id)}`)
    } catch {
      wishes.value.push(existing)
    }
  } else {
    const wishId = 'w_' + Date.now() + Math.random().toString(36).substring(2, 7)
    wishes.value.push({ id: wishId, userId: String(userId), date: dateStr, type: 'day_off' })
    try {
      await api.post('/wishes', { id: wishId, user_id: userId, date: dateStr, type: 'day_off' })
    } catch (err) {
      wishes.value = wishes.value.filter(w => w.id !== wishId)
      alert('Ошибка сохранения выходного: ' + err.message)
    }
  }
}

export async function assignVacationPeriod(userId, startDateStr, endDateStr, paidHours = 10, autoZeroWeekends = true) {
  let day = dayjs(startDateStr)
  const end = dayjs(endDateStr)
  if (!day.isValid() || !end.isValid() || day.isAfter(end)) return

  const batch = []
  let idx = 0

  while (day.isBefore(end) || day.isSame(end, 'day')) {
    const dateStr = day.format('YYYY-MM-DD')
    const isWeekend = day.day() === 0 || day.day() === 6
    const dayHours = (autoZeroWeekends && isWeekend) ? 0 : Number(paidHours)
    const timeLabel = dayHours === 0 ? 'Отп 0ч' : 'Отпуск'

    const existing = getShift(userId, dateStr)
    const id = existing ? existing.id : `s_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`

    if (existing) {
      existing.shiftType = 'vacation'
      existing.hours = dayHours
      existing.time = timeLabel
    } else {
      shifts.value.push({ id, userId: String(userId), date: dateStr, time: timeLabel, hours: dayHours, shiftType: 'vacation' })
    }

    batch.push({ id, user_id: userId, date: dateStr, time: timeLabel, hours: dayHours, shift_type: 'vacation' })
    idx++
    day = day.add(1, 'day')
  }

  try {
    await api.post('/shifts', batch)
  } catch (err) {
    alert('Ошибка сохранения отпуска: ' + err.message)
    await loadInitialData()
  }
}
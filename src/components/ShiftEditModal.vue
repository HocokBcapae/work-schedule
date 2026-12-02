<script setup>
import { reactive, computed, watch } from 'vue'

const props = defineProps({
  shift: { type: Object, default: null }
})
const emit = defineEmits(['close', 'save', 'delete'])

const form = reactive({
  id: null,
  startTime: '10:00',
  endTime: '20:00',
  // Для режима совмещения (2 склада в одну смену)
  p1Type: 'koper',
  p1Start: '09:00',
  p1End: '11:00',
  p2Type: 'main',
  p2Start: '11:00',
  p2End: '18:00',
  hours: 10,
  shiftType: 'main'
})

const quickPresets = [
  { label: '10:00–20:00', start: '10:00', end: '20:00', hours: 10 },
  { label: '10:00–15:00', start: '10:00', end: '15:00', hours: 5 },
  { label: '15:00–20:00', start: '15:00', end: '20:00', hours: 5 },
  { label: '09:00–18:00', start: '09:00', end: '18:00', hours: 9 },
  { label: '09:00–20:00', start: '09:00', end: '20:00', hours: 11 },
  { label: '12:00–20:00', start: '12:00', end: '20:00', hours: 8 }
]

const vacationPresets = [
  { label: 'Отп 0ч (вых)', hours: 0 },
  { label: 'Отп 9ч', hours: 9 },
  { label: 'Отп 10ч', hours: 10 },
  { label: 'Отп 11ч', hours: 11 }
]

function parseTimeRange(timeStr) {
  if (!timeStr) return { start: '10:00', end: '20:00' }
  const parts = timeStr.split(/[–—-]/).map(p => p.trim())
  if (parts.length === 2 && /^\d{1,2}:\d{2}$/.test(parts[0]) && /^\d{1,2}:\d{2}$/.test(parts[1])) {
    return { start: parts[0].padStart(5, '0'), end: parts[1].padStart(5, '0') }
  }
  return { start: '10:00', end: '20:00' }
}

function parseSplitTime(timeStr) {
  const def = {
    p1Type: 'koper', p1Start: '09:00', p1End: '11:00',
    p2Type: 'main', p2Start: '11:00', p2End: '18:00'
  }
  if (!timeStr || !timeStr.includes('|')) return def
  const [raw1, raw2] = timeStr.split('|').map(s => s.trim())
  const parsePart = (raw, fbType, fbStart, fbEnd) => {
    const isKop = /^коп/i.test(raw)
    const isMain = /^осн/i.test(raw)
    const type = isKop ? 'koper' : (isMain ? 'main' : fbType)
    const clean = raw.replace(/^(коп|осн)\s*/i, '').trim()
    const t = parseTimeRange(clean)
    return { type, start: t.start || fbStart, end: t.end || fbEnd }
  }
  const p1 = parsePart(raw1, 'koper', '09:00', '11:00')
  const p2 = parsePart(raw2, 'main', '11:00', '18:00')
  return {
    p1Type: p1.type, p1Start: p1.start, p1End: p1.end,
    p2Type: p2.type, p2Start: p2.start, p2End: p2.end
  }
}

function calcHours(start, end) {
  if (!start || !end) return 0
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  let startMins = sh * 60 + sm
  let endMins = eh * 60 + em
  if (endMins <= startMins) endMins += 24 * 60
  return Math.round(((endMins - startMins) / 60) * 100) / 100
}

const p1Hours = computed(() => calcHours(form.p1Start, form.p1End))
const p2Hours = computed(() => calcHours(form.p2Start, form.p2End))

watch(() => props.shift, (val) => {
  if (val) {
    form.id = val.id
    form.shiftType = val.shiftType || 'main'
    if (form.shiftType === 'split' || (val.time && val.time.includes('|'))) {
      form.shiftType = 'split'
      const sp = parseSplitTime(val.time)
      form.p1Type = sp.p1Type
      form.p1Start = sp.p1Start
      form.p1End = sp.p1End
      form.p2Type = sp.p2Type
      form.p2Start = sp.p2Start
      form.p2End = sp.p2End
    } else {
      const parsed = parseTimeRange(val.time)
      form.startTime = parsed.start
      form.endTime = parsed.end
    }
    form.hours = (val.hours !== null && val.hours !== undefined) ? Number(val.hours) : calcHours(form.startTime, form.endTime)
  }
}, { immediate: true })

function setMode(type) {
  form.shiftType = type
  if (type === 'split') {
    form.hours = Math.round((p1Hours.value + p2Hours.value) * 100) / 100
  } else if (type === 'main' || type === 'koper') {
    form.hours = calcHours(form.startTime, form.endTime)
  }
}

function onTimeChange() {
  form.hours = calcHours(form.startTime, form.endTime)
}

function onSplitTimeChange(part) {
  if (part === 1) {
    // Автоматически подставляем конец 1-й части в начало 2-й
    form.p2Start = form.p1End
  }
  form.hours = Math.round((p1Hours.value + p2Hours.value) * 100) / 100
}

function swapSplitWarehouses() {
  const tmp = form.p1Type
  form.p1Type = form.p2Type
  form.p2Type = tmp
}

function applyPreset(preset) {
  form.startTime = preset.start
  form.endTime = preset.end
  form.hours = preset.hours
}

function onSave() {
  const hoursNum = Number(form.hours)
  let timeStr = `${form.startTime}–${form.endTime}`

  if (form.shiftType === 'vacation') {
    timeStr = hoursNum === 0 ? 'Отп 0ч' : 'Отпуск'
  } else if (form.shiftType === 'split') {
    const l1 = `${form.p1Type === 'koper' ? 'Коп' : 'Осн'} ${form.p1Start}–${form.p1End}`
    const l2 = `${form.p2Type === 'koper' ? 'Коп' : 'Осн'} ${form.p2Start}–${form.p2End}`
    timeStr = `${l1} | ${l2}`
  }

  emit('save', {
    id: form.id,
    time: timeStr,
    hours: hoursNum,
    shiftType: form.shiftType
  })
}
</script>

<template>
  <div v-if="shift" class="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center z-50 p-4">
    <div class="bg-zinc-900 border border-zinc-800 rounded-xl p-5 sm:p-6 w-full max-w-md shadow-2xl">
      <div class="flex items-center justify-between mb-1">
        <h3 class="text-sm font-bold text-zinc-100">
          День: <span class="text-emerald-400">{{ shift.workerName }}</span>
        </h3>
        <span class="text-xs text-zinc-400">{{ shift.date }}</span>
      </div>
      <p class="text-[11px] text-zinc-500 mb-4">Настройка смены, совмещения складов или отпуска</p>

      <div class="space-y-4 text-xs">
        <!-- Тип дня: Основной / Копер / Совмещение / Отпуск -->
        <div>
          <label class="block text-zinc-400 mb-1.5 font-medium">Тип записи</label>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            <button
              type="button"
              @click="setMode('main')"
              class="py-2 px-2 rounded-lg border font-medium transition cursor-pointer text-center"
              :class="form.shiftType === 'main' ? 'bg-blue-600/30 text-blue-200 border-blue-500/70 font-bold' : 'bg-zinc-800 text-zinc-400 border-zinc-700'"
            >
              Основной
            </button>
            <button
              type="button"
              @click="setMode('koper')"
              class="py-2 px-2 rounded-lg border font-medium transition cursor-pointer text-center"
              :class="form.shiftType === 'koper' ? 'bg-orange-600/30 text-orange-200 border-orange-500/70 font-bold' : 'bg-zinc-800 text-zinc-400 border-zinc-700'"
            >
              Копер
            </button>
            <button
              type="button"
              @click="setMode('split')"
              class="py-2 px-2 rounded-lg border font-medium transition cursor-pointer text-center"
              :class="form.shiftType === 'split' ? 'bg-emerald-600/30 text-emerald-200 border-emerald-500/70 font-bold' : 'bg-zinc-800 text-zinc-400 border-zinc-700'"
            >
              ⚡ 2 склада
            </button>
            <button
              type="button"
              @click="setMode('vacation')"
              class="py-2 px-2 rounded-lg border font-medium transition cursor-pointer text-center"
              :class="form.shiftType === 'vacation' ? 'bg-purple-600/30 text-purple-200 border-purple-500/70 font-bold' : 'bg-zinc-800 text-zinc-400 border-zinc-700'"
            >
              🏖 Отпуск
            </button>
          </div>
        </div>

        <!-- РЕЖИМ 1: СОВМЕЩЕНИЕ ДВУХ СКЛАДОВ -->
        <div v-if="form.shiftType === 'split'" class="space-y-3">
          <!-- ЧАСТЬ 1 -->
          <div class="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="font-bold text-zinc-200">1-я часть смены ({{ p1Hours }}ч)</span>
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  @click="form.p1Type = 'koper'"
                  class="px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer transition"
                  :class="form.p1Type === 'koper' ? 'bg-orange-600/40 text-orange-200 border-orange-500' : 'bg-zinc-900 text-zinc-500 border-zinc-800'"
                >
                  Копер
                </button>
                <button
                  type="button"
                  @click="form.p1Type = 'main'"
                  class="px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer transition"
                  :class="form.p1Type === 'main' ? 'bg-blue-600/40 text-blue-200 border-blue-500' : 'bg-zinc-900 text-zinc-500 border-zinc-800'"
                >
                  Основной
                </button>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <span class="text-[10px] text-zinc-500 block mb-0.5">С</span>
                <input v-model="form.p1Start" @change="onSplitTimeChange(1)" type="time" class="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-zinc-100 font-bold">
              </div>
              <div>
                <span class="text-[10px] text-zinc-500 block mb-0.5">До</span>
                <input v-model="form.p1End" @change="onSplitTimeChange(1)" type="time" class="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-zinc-100 font-bold">
              </div>
            </div>
          </div>

          <div class="flex justify-center -my-1">
            <button
              type="button"
              @click="swapSplitWarehouses"
              class="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-[11px] font-semibold border border-zinc-700 cursor-pointer transition"
            >
              ⇅ Поменять склады местами
            </button>
          </div>

          <!-- ЧАСТЬ 2 -->
          <div class="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="font-bold text-zinc-200">2-я часть смены ({{ p2Hours }}ч)</span>
              <div class="flex items-center gap-1">
                <button
                  type="button"
                  @click="form.p2Type = 'koper'"
                  class="px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer transition"
                  :class="form.p2Type === 'koper' ? 'bg-orange-600/40 text-orange-200 border-orange-500' : 'bg-zinc-900 text-zinc-500 border-zinc-800'"
                >
                  Копер
                </button>
                <button
                  type="button"
                  @click="form.p2Type = 'main'"
                  class="px-2 py-0.5 rounded border text-[11px] font-bold cursor-pointer transition"
                  :class="form.p2Type === 'main' ? 'bg-blue-600/40 text-blue-200 border-blue-500' : 'bg-zinc-900 text-zinc-500 border-zinc-800'"
                >
                  Основной
                </button>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <span class="text-[10px] text-zinc-500 block mb-0.5">С</span>
                <input v-model="form.p2Start" @change="onSplitTimeChange(2)" type="time" class="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-zinc-100 font-bold">
              </div>
              <div>
                <span class="text-[10px] text-zinc-500 block mb-0.5">До</span>
                <input v-model="form.p2End" @change="onSplitTimeChange(2)" type="time" class="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-zinc-100 font-bold">
              </div>
            </div>
          </div>
        </div>

        <!-- РЕЖИМ 2: ОТПУСК -->
        <div v-else-if="form.shiftType === 'vacation'" class="space-y-3">
          <div>
            <label class="block text-zinc-400 mb-1.5 font-medium">Оплата дня отпуска:</label>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                v-for="vp in vacationPresets"
                :key="vp.hours"
                type="button"
                @click="form.hours = vp.hours"
                class="py-2 px-2 rounded-lg border font-bold text-center transition cursor-pointer"
                :class="form.hours === vp.hours
                  ? 'bg-purple-600/40 text-purple-100 border-purple-400'
                  : 'bg-zinc-950 text-zinc-300 border-zinc-700 hover:border-zinc-500'"
              >
                {{ vp.label }}
              </button>
            </div>
          </div>
        </div>

        <!-- РЕЖИМ 3: ОБЫЧНАЯ СМЕНА НА 1 СКЛАДЕ -->
        <template v-else>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-zinc-400 mb-1 font-medium">Со скольки</label>
              <input v-model="form.startTime" @change="onTimeChange" type="time" class="w-full bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 text-zinc-100 text-base font-bold focus:outline-none focus:border-emerald-500">
            </div>
            <div>
              <label class="block text-zinc-400 mb-1 font-medium">До скольки</label>
              <input v-model="form.endTime" @change="onTimeChange" type="time" class="w-full bg-zinc-950 border border-zinc-700 rounded-lg p-2.5 text-zinc-100 text-base font-bold focus:outline-none focus:border-emerald-500">
            </div>
          </div>

          <div>
            <label class="block text-zinc-400 mb-1.5 font-medium">Быстрый выбор интервала:</label>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="p in quickPresets"
                :key="p.label"
                type="button"
                @click="applyPreset(p)"
                class="px-2.5 py-1 rounded-md border text-[11px] font-semibold transition cursor-pointer"
                :class="form.startTime === p.start && form.endTime === p.end
                  ? 'bg-zinc-100 text-zinc-950 border-zinc-100'
                  : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:border-zinc-500'"
              >
                {{ p.label }} ({{ p.hours }}ч)
              </button>
            </div>
          </div>
        </template>

        <!-- Итого часов -->
        <div>
          <div class="flex items-center justify-between mb-1">
            <label class="text-zinc-400 font-medium">Всего часов в табель и ЗП</label>
            <span class="text-[10px] text-zinc-500">Авторасчет (можно поправить)</span>
          </div>
          <input v-model.number="form.hours" type="number" step="0.5" min="0" max="24" class="w-full bg-zinc-800 border border-zinc-700 rounded-lg p-2 text-emerald-400 text-sm font-bold focus:outline-none focus:border-zinc-500">
        </div>
      </div>

      <div class="flex items-center justify-between gap-2 mt-6 pt-4 border-t border-zinc-800">
        <button type="button" @click="emit('delete', form.id)" class="px-3 py-2 bg-red-950/60 hover:bg-red-900 text-red-300 border border-red-800/60 rounded-lg text-xs transition cursor-pointer">
          Удалить
        </button>
        <div class="flex items-center gap-2">
          <button type="button" @click="emit('close')" class="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-xs transition cursor-pointer">Отмена</button>
          <button type="button" @click="onSave" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition cursor-pointer">Сохранить</button>
        </div>
      </div>
    </div>
  </div>
</template>
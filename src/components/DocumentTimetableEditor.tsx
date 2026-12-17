'use client'

import {
  TIMETABLE_DAY_OPTIONS,
  createEmptySlotDraft,
  createEmptyTimetableDraft,
  type TimetableDraft,
  type TimetableSlotDraft,
} from '@/lib/documents/bundle-editor'

interface DocumentTimetableEditorProps {
  timetable: TimetableDraft | null
  docTitle: string
  onChange: (next: TimetableDraft | null) => void
  onRemove?: () => void
  removedSnapshot?: TimetableDraft | null
  onUndoRemove?: () => void
  disabled?: boolean
  showPersistenceBadge?: boolean
}

export function DocumentTimetableEditor({
  timetable,
  docTitle,
  onChange,
  onRemove,
  removedSnapshot,
  onUndoRemove,
  disabled = false,
  showPersistenceBadge = false,
}: DocumentTimetableEditorProps) {
  const updateSlotField = <K extends keyof TimetableSlotDraft>(
    clientKey: string,
    field: K,
    value: TimetableSlotDraft[K],
  ) => {
    if (!timetable) return
    onChange({
      ...timetable,
      entries: timetable.entries.map((slot) =>
        slot.clientKey === clientKey ? { ...slot, [field]: value } : slot,
      ),
    })
  }

  const addSlot = () => {
    if (!timetable || timetable.entries.length >= 500) return
    const lastDay = timetable.entries[timetable.entries.length - 1]?.day_of_week ?? 1
    onChange({
      ...timetable,
      entries: [...timetable.entries, createEmptySlotDraft(lastDay)],
    })
  }

  const removeSlot = (clientKey: string) => {
    if (!timetable || timetable.entries.length <= 1) return
    onChange({
      ...timetable,
      entries: timetable.entries.filter((slot) => slot.clientKey !== clientKey),
    })
  }

  const handleRemoveTimetable = () => {
    if (onRemove) {
      onRemove()
    } else {
      onChange(null)
    }
  }

  if (!timetable) {
    return (
      <div className="space-y-3">
        {removedSnapshot && onUndoRemove && (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              Timetable &ldquo;{removedSnapshot.name}&rdquo; will be deleted when you save changes.
            </span>
            <button
              type="button"
              disabled={disabled}
              onClick={onUndoRemove}
              className="px-3 py-1 bg-white border border-amber-300 rounded-lg font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer self-start sm:self-auto"
            >
              Undo Remove
            </button>
          </div>
        )}

        <div className="p-6 text-center rounded-xl border border-dashed border-gray-300 bg-gray-50/50 space-y-3">
          <p className="text-xs font-semibold text-gray-700">
            No weekly timetable attached to this document
          </p>
          <p className="text-[11px] text-gray-500 max-w-md mx-auto">
            Create a structured weekly schedule to populate targeted students&apos; Weekly Timetable tab.
          </p>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(createEmptyTimetableDraft(docTitle))}
            className="px-4 py-2 bg-[#176b61] hover:bg-[#12564f] text-white text-xs font-semibold rounded-full shadow-2xs cursor-pointer disabled:opacity-50"
          >
            + Create Weekly Timetable
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/50 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-bold text-gray-900">Timetable Header</h4>
            {showPersistenceBadge && (
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  timetable.id
                    ? 'bg-[#edf6f3] text-[#176b61] border border-[#cce5df]'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {timetable.id ? 'Existing' : 'New'}
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={handleRemoveTimetable}
            className="text-xs font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            Remove Timetable
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6">
            <label htmlFor="tt-header-name" className="block text-[11px] font-semibold text-gray-700 mb-1">
              Schedule Name *
            </label>
            <input
              id="tt-header-name"
              type="text"
              disabled={disabled}
              value={timetable.name}
              onChange={(e) => onChange({ ...timetable, name: e.target.value })}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-[#176b61] outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="tt-header-from" className="block text-[11px] font-semibold text-gray-700 mb-1">
              Valid From *
            </label>
            <input
              id="tt-header-from"
              type="date"
              disabled={disabled}
              value={timetable.valid_from}
              onChange={(e) => onChange({ ...timetable, valid_from: e.target.value })}
              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="tt-header-until" className="block text-[11px] font-semibold text-gray-700 mb-1">
              Valid Until
            </label>
            <input
              id="tt-header-until"
              type="date"
              disabled={disabled}
              value={timetable.valid_until}
              onChange={(e) => onChange({ ...timetable, valid_until: e.target.value })}
              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
            Class Slots ({timetable.entries.length})
          </h4>
          <p className="text-[11px] text-gray-500">
            At least 1 slot is required while a timetable is attached.
          </p>
        </div>
        <button
          type="button"
          onClick={addSlot}
          disabled={disabled || timetable.entries.length >= 500}
          className="px-3.5 py-1.5 bg-[#edf6f3] hover:bg-[#dceee9] text-[#176b61] border border-[#cce5df] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          + Add Slot
        </button>
      </div>

      <div className="space-y-2.5">
        {timetable.entries.map((slot, index) => (
          <div
            key={slot.clientKey}
            className="p-3.5 rounded-xl border border-gray-200 bg-white space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-gray-700">
                Slot #{index + 1}
              </span>
              <button
                type="button"
                onClick={() => removeSlot(slot.clientKey)}
                disabled={disabled || timetable.entries.length <= 1}
                title={
                  timetable.entries.length <= 1
                    ? 'At least one slot is required. Use Remove Timetable above to delete the whole schedule.'
                    : 'Remove slot'
                }
                className="text-xs font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 px-2 py-0.5 rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Remove Slot
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Day *
                </label>
                <select
                  aria-label={`Slot ${index + 1} day`}
                  disabled={disabled}
                  value={slot.day_of_week}
                  onChange={(e) =>
                    updateSlotField(slot.clientKey, 'day_of_week', Number(e.target.value))
                  }
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                >
                  {TIMETABLE_DAY_OPTIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Start Time *
                </label>
                <input
                  type="time"
                  aria-label={`Slot ${index + 1} start time`}
                  disabled={disabled}
                  value={slot.start_time}
                  onChange={(e) =>
                    updateSlotField(slot.clientKey, 'start_time', e.target.value)
                  }
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  End Time *
                </label>
                <input
                  type="time"
                  aria-label={`Slot ${index + 1} end time`}
                  disabled={disabled}
                  value={slot.end_time}
                  onChange={(e) =>
                    updateSlotField(slot.clientKey, 'end_time', e.target.value)
                  }
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  aria-label={`Slot ${index + 1} subject`}
                  disabled={disabled}
                  value={slot.subject}
                  onChange={(e) =>
                    updateSlotField(slot.clientKey, 'subject', e.target.value)
                  }
                  placeholder="e.g. Operating Systems"
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Room
                </label>
                <input
                  type="text"
                  aria-label={`Slot ${index + 1} room`}
                  disabled={disabled}
                  value={slot.room}
                  onChange={(e) =>
                    updateSlotField(slot.clientKey, 'room', e.target.value)
                  }
                  placeholder="e.g. CS-204"
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Instructor
                </label>
                <input
                  type="text"
                  aria-label={`Slot ${index + 1} instructor`}
                  disabled={disabled}
                  value={slot.instructor}
                  onChange={(e) =>
                    updateSlotField(slot.clientKey, 'instructor', e.target.value)
                  }
                  placeholder="e.g. Dr. Kavita Rao"
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

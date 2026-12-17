'use client'

import type { AcademicEventType } from '@/types/database'
import { ACADEMIC_EVENT_TYPES, EVENT_TYPE_META } from '@/utils/constants'
import {
  createEmptyEventDraft,
  type EventDraft,
} from '@/lib/documents/bundle-editor'

interface DocumentEventsEditorProps {
  events: EventDraft[]
  onChange: (next: EventDraft[]) => void
  disabled?: boolean
  showPersistenceBadges?: boolean
  heading?: string
  description?: string
  emptyTitle?: string
  emptyDescription?: string
}

export function DocumentEventsEditor({
  events,
  onChange,
  disabled = false,
  showPersistenceBadges = false,
  heading,
  description = 'Add, edit, or remove exam dates and deadlines (timestamps in IST / Asia/Kolkata).',
  emptyTitle = 'No academic events linked',
  emptyDescription = 'Add calendar milestones so targeted students see them on their Academic Calendar.',
}: DocumentEventsEditorProps) {
  const updateField = <K extends keyof EventDraft>(
    clientKey: string,
    field: K,
    value: EventDraft[K],
  ) => {
    onChange(
      events.map((ev) => (ev.clientKey === clientKey ? { ...ev, [field]: value } : ev)),
    )
  }

  const removeEvent = (clientKey: string) => {
    onChange(events.filter((ev) => ev.clientKey !== clientKey))
  }

  const addEvent = () => {
    if (events.length >= 200) return
    onChange([...events, createEmptyEventDraft()])
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-gray-900">
            {heading ?? `Linked Academic Events (${events.length})`}
          </h4>
          <p className="text-[11px] text-gray-500">{description}</p>
        </div>
        <button
          type="button"
          onClick={addEvent}
          disabled={disabled || events.length >= 200}
          className="px-3.5 py-1.5 bg-[#edf6f3] hover:bg-[#dceee9] text-[#176b61] border border-[#cce5df] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          + Add Event
        </button>
      </div>

      {events.length === 0 ? (
        <div className="p-6 text-center rounded-xl border border-dashed border-gray-300 bg-gray-50/50 space-y-1.5">
          <p className="text-xs font-semibold text-gray-700">{emptyTitle}</p>
          <p className="text-[11px] text-gray-500">{emptyDescription}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {events.map((ev, index) => (
            <div
              key={ev.clientKey}
              className="p-4 rounded-xl border border-gray-200 bg-gray-50/40 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-gray-700">
                    Event #{index + 1}
                  </span>
                  {showPersistenceBadges && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        ev.id
                          ? 'bg-[#edf6f3] text-[#176b61] border border-[#cce5df]'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {ev.id ? 'Existing' : 'New'}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => removeEvent(ev.clientKey)}
                  className="text-xs font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 px-2.5 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  Remove Event
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7">
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Event Title *
                  </label>
                  <input
                    type="text"
                    aria-label={`Event ${index + 1} title`}
                    disabled={disabled}
                    value={ev.title}
                    onChange={(e) => updateField(ev.clientKey, 'title', e.target.value)}
                    placeholder="e.g. Operating Systems Mid-Sem Exam"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-[#176b61] outline-none"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Event Type *
                  </label>
                  <select
                    aria-label={`Event ${index + 1} type`}
                    disabled={disabled}
                    value={ev.event_type}
                    onChange={(e) =>
                      updateField(
                        ev.clientKey,
                        'event_type',
                        e.target.value as AcademicEventType,
                      )
                    }
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-[#176b61] outline-none"
                  >
                    {ACADEMIC_EVENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {EVENT_TYPE_META[t].icon} {EVENT_TYPE_META[t].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id={`event-allday-${ev.clientKey}`}
                  disabled={disabled}
                  checked={ev.all_day}
                  onChange={(e) => updateField(ev.clientKey, 'all_day', e.target.checked)}
                  className="w-3.5 h-3.5 text-[#176b61] rounded border-gray-300 focus:ring-[#176b61]"
                />
                <label
                  htmlFor={`event-allday-${ev.clientKey}`}
                  className="text-xs font-medium text-gray-700 cursor-pointer"
                >
                  All-day milestone
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    aria-label={`Event ${index + 1} start date`}
                    disabled={disabled}
                    value={ev.startDate}
                    onChange={(e) => updateField(ev.clientKey, 'startDate', e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                  />
                </div>

                {!ev.all_day && (
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                      Start Time (IST) *
                    </label>
                    <input
                      type="time"
                      aria-label={`Event ${index + 1} start time`}
                      disabled={disabled}
                      value={ev.startTime}
                      onChange={(e) => updateField(ev.clientKey, 'startTime', e.target.value)}
                      className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    End Date (optional)
                  </label>
                  <input
                    type="date"
                    aria-label={`Event ${index + 1} end date`}
                    disabled={disabled}
                    value={ev.endDate}
                    onChange={(e) => updateField(ev.clientKey, 'endDate', e.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                  />
                </div>

                {!ev.all_day && (
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                      End Time (IST)
                    </label>
                    <input
                      type="time"
                      aria-label={`Event ${index + 1} end time`}
                      disabled={disabled}
                      value={ev.endTime}
                      onChange={(e) => updateField(ev.clientKey, 'endTime', e.target.value)}
                      className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Event Notes (optional)
                </label>
                <input
                  type="text"
                  aria-label={`Event ${index + 1} description`}
                  disabled={disabled}
                  value={ev.description}
                  onChange={(e) => updateField(ev.clientKey, 'description', e.target.value)}
                  placeholder="Hall, instructions, or cutoff details..."
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-[#176b61] outline-none"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

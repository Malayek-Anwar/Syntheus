'use client'

import type { ChatConversationSummary } from '@/lib/chat/types'
import { formatInstitutionalDate } from '@/utils/deadlines'

interface ChatHistorySidebarProps {
  conversations: ChatConversationSummary[]
  activeConversationId: string | null
  isDesktopOpen: boolean
  isMobileOpen: boolean
  isBusy: boolean
  onSelectConversation: (conversationId: string) => void
  onNewChat: () => void
  onRequestDeleteConversation: (conversation: ChatConversationSummary) => void
  onCloseMobile: () => void
}

function SidebarContent({
  conversations,
  activeConversationId,
  isBusy,
  onSelectConversation,
  onNewChat,
  onRequestDeleteConversation,
  onCloseMobile,
  showMobileClose,
}: {
  conversations: ChatConversationSummary[]
  activeConversationId: string | null
  isBusy: boolean
  onSelectConversation: (conversationId: string) => void
  onNewChat: () => void
  onRequestDeleteConversation: (conversation: ChatConversationSummary) => void
  onCloseMobile?: () => void
  showMobileClose?: boolean
}) {
  return (
    <div className="flex flex-col h-full">
      <div className="h-14 flex items-center justify-between px-4 border-b border-[#dfe7e3] flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700 truncate">
            Conversations
          </span>
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#edf6f3] text-[#176b61] border border-[#cce5df]">
            {conversations.length}
          </span>
        </div>
        {showMobileClose && onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
            aria-label="Close chat history"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      <div className="p-3 border-b border-[#dfe7e3] flex-shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat()
            onCloseMobile?.()
          }}
          disabled={isBusy}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-[#176b61] hover:bg-[#12564f] text-white shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
          </svg>
          <span>New Chat</span>
        </button>
      </div>

      <nav
        aria-label="Chat conversation history"
        className="flex-1 overflow-y-auto p-3 space-y-1.5"
      >
        {conversations.length === 0 ? (
          <div className="text-center py-8 px-3">
            <p className="text-xs font-medium text-gray-500">No saved conversations yet</p>
            <p className="text-[11px] text-gray-400 mt-1">
              Ask a question to start your first grounded study thread.
            </p>
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeConversationId
            return (
              <div
                key={conv.id}
                className={`group flex items-center gap-1 rounded-lg border transition-all ${
                  isActive
                    ? 'bg-[#e8f3f0] text-[#176b61] border-[#cce5df] shadow-2xs'
                    : 'border-transparent text-gray-600 hover:bg-[#f1f5f3] hover:text-gray-900'
                }`}
              >
                <button
                  type="button"
                  disabled={isBusy}
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => {
                    onSelectConversation(conv.id)
                    onCloseMobile?.()
                  }}
                  className="flex-1 min-w-0 flex items-start gap-2.5 px-3 py-2 text-left cursor-pointer disabled:opacity-50"
                >
                  <svg
                    className={`w-4 h-4 mt-0.5 flex-shrink-0 transition-colors ${
                      isActive ? 'text-[#176b61]' : 'text-gray-400 group-hover:text-gray-600'
                    }`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                  </svg>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs truncate ${
                        isActive ? 'font-semibold text-[#176b61]' : 'font-medium text-gray-800'
                      }`}
                      title={conv.title}
                    >
                      {conv.title}
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      {formatInstitutionalDate(conv.updated_at, {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRequestDeleteConversation(conv)}
                  aria-label={`Delete conversation ${conv.title}`}
                  title="Delete conversation"
                  className="p-1.5 mr-1.5 rounded-md text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-40 flex-shrink-0"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>
            )
          })
        )}
      </nav>
    </div>
  )
}

export function ChatHistorySidebar({
  conversations,
  activeConversationId,
  isDesktopOpen,
  isMobileOpen,
  isBusy,
  onSelectConversation,
  onNewChat,
  onRequestDeleteConversation,
  onCloseMobile,
}: ChatHistorySidebarProps) {
  return (
    <>
      {isDesktopOpen && (
        <aside
          aria-label="Desktop conversation history"
          className="hidden lg:flex lg:w-64 lg:flex-col lg:flex-shrink-0 bg-[#fbfcfb] border-r border-[#dfe7e3]"
        >
          <SidebarContent
            conversations={conversations}
            activeConversationId={activeConversationId}
            isBusy={isBusy}
            onSelectConversation={onSelectConversation}
            onNewChat={onNewChat}
            onRequestDeleteConversation={onRequestDeleteConversation}
          />
        </aside>
      )}

      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#24302d]/25 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
          />
          <div className="relative flex-1 flex flex-col max-w-xs w-full bg-white shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            <SidebarContent
              conversations={conversations}
              activeConversationId={activeConversationId}
              isBusy={isBusy}
              onSelectConversation={onSelectConversation}
              onNewChat={onNewChat}
              onRequestDeleteConversation={onRequestDeleteConversation}
              onCloseMobile={onCloseMobile}
              showMobileClose
            />
          </div>
        </div>
      )}
    </>
  )
}

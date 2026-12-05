import React, { useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Search,
  Sun,
  Moon,
  X,
  Database,
  MessageSquare,
  Bookmark,
} from "lucide-react";
import { Conversation, MemoryItem } from "../types";
import { PWAInstallButton } from "./PWAInstallButton";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  memories: MemoryItem[];
  onAddMemory: (content: string, category: string) => Promise<void>;
  onDeleteMemory: (id: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  supabaseMissingTables: boolean;
  onOpenSchemaModal: () => void;
  isLoadingInitial: boolean;
  requestedTab?: "chats" | "memories";
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin}m`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h`;
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  } catch {
    return "";
  }
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  memories,
  onAddMemory,
  onDeleteMemory,
  isDark,
  onToggleTheme,
  supabaseMissingTables,
  onOpenSchemaModal,
  isLoadingInitial,
  requestedTab,
}) => {
  const [tab, setTab] = useState<"chats" | "memories">(requestedTab ?? "chats");
  useEffect(() => {
    if (requestedTab) setTab(requestedTab);
  }, [requestedTab]);
  const [filterText, setFilterText] = useState("");
  const [newMemoryText, setNewMemoryText] = useState("");
  const [newMemoryCategory, setNewMemoryCategory] = useState("preference");
  const [isAddingMemory, setIsAddingMemory] = useState(false);

  const filteredConversations = conversations.filter((c) =>
    c.title.toLowerCase().includes(filterText.trim().toLowerCase())
  );

  const filteredMemories = memories.filter(
    (m) =>
      m.content.toLowerCase().includes(filterText.trim().toLowerCase()) ||
      m.category.toLowerCase().includes(filterText.trim().toLowerCase())
  );

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryText.trim() || isAddingMemory) return;
    setIsAddingMemory(true);
    try {
      await onAddMemory(newMemoryText.trim(), newMemoryCategory);
      setNewMemoryText("");
    } finally {
      setIsAddingMemory(false);
    }
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[280px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 transition-transform duration-200 ease-out dark:border-slate-800 dark:bg-[#0F1521] lg:static lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label="Workspace navigation"
      >
        {/* Brand Header */}
        <div className="border-b border-slate-200 px-3.5 py-3 dark:border-slate-800">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/assets/aistudio/image_032cbab4.png"
                alt="BHASHA AI — India's Complete AI Assistant"
                className="h-12 w-20 shrink-0 rounded-lg border border-slate-200 object-cover bg-[#050B18] dark:border-slate-700"
              />
              <div className="min-w-0">
                <div className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                  BHASHA AI
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Chat · Learn · Create · Grow
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Primary New Chat Action */}
        <div className="px-4 pt-3.5 pb-2">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#9A3412] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C2410C] whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>New Chat</span>
          </button>
        </div>

        {/* Segmented Tab Switcher */}
        <div className="px-4 py-2">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setTab("chats")}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === "chats"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5 shrink-0" />
              <span>Chats</span>
              <span className="tabular-nums text-slate-400 dark:text-slate-500">
                {conversations.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("memories")}
              className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-md px-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === "memories"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Bookmark className="h-3.5 w-3.5 shrink-0" />
              <span>Memories</span>
              <span className="tabular-nums text-slate-400 dark:text-slate-500">
                {memories.length}
              </span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="px-4 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={
                tab === "chats" ? "Filter chats..." : "Filter memories..."
              }
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#C2410C] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* List Viewport */}
        <div className="flex-1 overflow-y-auto px-3 py-1">
          {isLoadingInitial ? (
            <div className="space-y-2 px-1 py-2">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-10 rounded-lg bg-slate-200/70 animate-pulse dark:bg-slate-800/70"
                />
              ))}
            </div>
          ) : tab === "chats" ? (
            filteredConversations.length === 0 ? (
              <div className="px-3 py-8 text-center">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {filterText ? "No matching chats" : "No saved chats yet"}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Start a conversation to save your history automatically.
                </p>
              </div>
            ) : (
              <ul className="space-y-1">
                {filteredConversations.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  return (
                    <li key={conv.id} className="group relative flex items-center">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv.id);
                          onClose();
                        }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 pr-10 text-left text-sm transition-colors ${
                          isActive
                            ? "bg-white font-medium text-slate-900 border border-slate-200 dark:border-slate-700 dark:bg-slate-800/90 dark:text-white"
                            : "text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/50"
                        }`}
                      >
                        <span className="truncate">{conv.title}</span>
                        <span className="shrink-0 text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                          {formatShortDate(conv.updated_at)}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteConversation(conv.id);
                        }}
                        className="absolute right-1 flex h-9 w-9 items-center justify-center rounded-md text-slate-400 opacity-100 transition-opacity hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
                        aria-label={`Delete chat ${conv.title}`}
                        title="Delete chat"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : (
            <div className="space-y-3 px-1">
              <form
                onSubmit={handleSaveMemory}
                className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
              >
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Add persistent memory
                </label>
                <textarea
                  rows={2}
                  value={newMemoryText}
                  onChange={(e) => setNewMemoryText(e.target.value)}
                  placeholder="e.g., Explain coding concepts in Hinglish..."
                  className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#C2410C] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={newMemoryCategory}
                    onChange={(e) => setNewMemoryCategory(e.target.value)}
                    aria-label="Memory category"
                    className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-[#C2410C] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  >
                    <option value="preference">Preference</option>
                    <option value="language">Language</option>
                    <option value="profile">Profile</option>
                    <option value="goal">Goal</option>
                    <option value="work">Work</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!newMemoryText.trim() || isAddingMemory}
                    className="h-8 rounded-md bg-slate-900 px-3 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap"
                  >
                    {isAddingMemory ? "Saving..." : "Save"}
                  </button>
                </div>
              </form>

              {filteredMemories.length === 0 ? (
                <div className="px-2 py-6 text-center">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    No saved memories yet
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Facts and preferences shared in chat are automatically saved here for every new session.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {filteredMemories.map((mem) => (
                    <li
                      key={mem.id}
                      className="group flex items-start justify-between gap-2 py-2.5 px-1"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                          {mem.content}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="capitalize">{mem.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatShortDate(mem.created_at)}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(mem.id)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        aria-label="Delete memory"
                        title="Delete memory"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Sidebar Footer */}
        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <PWAInstallButton variant="sidebar" />
          {supabaseMissingTables && (
            <button
              type="button"
              onClick={onOpenSchemaModal}
              className="mb-2 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5 shrink-0" />
              <span>Setup Database Tables</span>
            </button>
          )}
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              India&apos;s AI Assistant
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

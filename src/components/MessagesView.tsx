import React, { useState, useEffect, useRef } from 'react';
import { ChatConversationSummary, ChatMessage, User, UserRole } from '../types';
import { api } from '../api';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Hash,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Users,
} from 'lucide-react';

interface MessagesViewProps {
  user: User;
  onUnreadCountChange?: (count: number) => void;
}

const roleBadgeStyles: Record<UserRole, { label: string; avatar: string; pill: string }> = {
  Manager: {
    label: 'Team Manager',
    avatar: 'bg-purple-100 text-purple-700 dark:bg-purple-950/70 dark:text-purple-300',
    pill: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300',
  },
  Developer: {
    label: 'Software Developer',
    avatar: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
    pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  QA: {
    label: 'Quality Tester',
    avatar: 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
    pill: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
  },
  Designer: {
    label: 'Product Designer',
    avatar: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
    pill: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300',
  },
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) +
    ' ' +
    date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  user,
  onUnreadCountChange,
}) => {
  const [team, setTeam] = useState<User[]>([]);
  const [summaries, setSummaries] = useState<Record<string, ChatConversationSummary>>({});
  const [activePeerId, setActivePeerId] = useState<string>('team');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const prevMsgCountRef = useRef<number>(0);

  const loadContactsAndSummaries = async () => {
    try {
      const [teamList, summaryRes] = await Promise.all([
        api.getTeam(),
        api.getMessageSummaries(),
      ]);
      setTeam(teamList);
      const map: Record<string, ChatConversationSummary> = {};
      for (const s of summaryRes.summaries) {
        map[s.peerId] = s;
      }
      setSummaries(map);
      onUnreadCountChange?.(summaryRes.totalUnread);
    } catch (err) {
      console.error('Failed to load messenger contacts', err);
    } finally {
      setLoadingContacts(false);
    }
  };

  const loadActiveMessages = async (peerId: string, showSpinner = false) => {
    if (showSpinner) setLoadingMessages(true);
    try {
      const data = await api.getMessages(peerId);
      setMessages(data);

      // Mark direct messages from this peer as read
      if (peerId !== 'team' && data.some((m) => m.senderId === peerId && !m.read)) {
        await api.markMessagesRead(peerId);
        loadContactsAndSummaries();
      }
    } catch (err) {
      console.error('Failed to load messages', err);
    } finally {
      if (showSpinner) setLoadingMessages(false);
    }
  };

  useEffect(() => {
    loadContactsAndSummaries();
  }, []);

  useEffect(() => {
    prevMsgCountRef.current = 0;
    loadActiveMessages(activePeerId, true);

    const interval = setInterval(() => {
      loadActiveMessages(activePeerId, false);
      loadContactsAndSummaries();
    }, 3000);

    return () => clearInterval(interval);
  }, [activePeerId]);

  useEffect(() => {
    if (messages.length > prevMsgCountRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: prevMsgCountRef.current === 0 ? 'auto' : 'smooth' });
    }
    prevMsgCountRef.current = messages.length;
  }, [messages]);

  const handleSelectPeer = (peerId: string) => {
    setActivePeerId(peerId);
    setMobileShowChat(true);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;

    setSending(true);
    try {
      const recipientId = activePeerId === 'team' ? null : activePeerId;
      const created = await api.sendMessage(recipientId, content);
      setMessages((prev) => [...prev, created]);
      setDraft('');
      loadContactsAndSummaries();
    } catch (err) {
      console.error('Failed to send message', err);
    } finally {
      setSending(false);
    }
  };

  const teammates = team
    .filter((m) => m.id !== user.id)
    .filter((m) => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        m.name.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const aTime = summaries[a.id]?.lastMessageAt ? new Date(summaries[a.id].lastMessageAt!).getTime() : 0;
      const bTime = summaries[b.id]?.lastMessageAt ? new Date(summaries[b.id].lastMessageAt!).getTime() : 0;
      if (aTime !== bTime) return bTime - aTime;
      return a.name.localeCompare(b.name);
    });

  const activePeerUser = activePeerId === 'team' ? null : team.find((m) => m.id === activePeerId) || null;
  const teamSummary = summaries['team'];

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs text-indigo-600 dark:text-indigo-400 font-semibold mb-1">
              <span>TEAM COMMUNICATION · LIVE MESSENGER</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Team Messages
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
              Chat directly with any registered teammate or coordinate together in the All Team group chat. New accounts appear here automatically.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
            <Users className="h-3.5 w-3.5 text-indigo-500" />
            <span>{team.length} Registered Accounts</span>
          </div>
        </div>
      </div>

      {/* Messenger Split Container */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl shadow-xs overflow-hidden flex h-[620px]">
        {/* Left Column: Contacts & Conversations */}
        <div
          className={`w-full md:w-80 border-r border-slate-200 dark:border-slate-800 flex flex-col shrink-0 ${
            mobileShowChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Search Input */}
          <div className="p-3 border-b border-slate-100 dark:border-slate-800">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search teammates or roles..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-slate-400"
              />
            </div>
          </div>

          {/* Conversation List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {/* Pinned Team Group Chat */}
            <button
              type="button"
              onClick={() => handleSelectPeer('team')}
              className={`w-full p-3 text-left flex items-center gap-3 transition-colors ${
                activePeerId === 'team'
                  ? 'bg-slate-100 dark:bg-slate-800'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="h-10 w-10 rounded-full bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 flex items-center justify-center shrink-0">
                <Hash className="h-4 w-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    All Team Chat
                  </span>
                  {teamSummary?.lastMessageAt && (
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {formatTime(teamSummary.lastMessageAt)}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {teamSummary?.lastMessage || 'Group channel for all company teammates'}
                </p>
              </div>
            </button>

            {/* Section Header */}
            <div className="px-3 py-2 bg-slate-50/70 dark:bg-slate-900/80 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Direct Messages ({teammates.length})
            </div>

            {loadingContacts ? (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading accounts...</span>
              </div>
            ) : teammates.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No matching teammates found.
              </div>
            ) : (
              teammates.map((member) => {
                const isSelected = activePeerId === member.id;
                const roleStyle = roleBadgeStyles[member.role];
                const summary = summaries[member.id];
                const unread = summary?.unreadCount || 0;

                return (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => handleSelectPeer(member.id)}
                    className={`w-full p-3 text-left flex items-center gap-3 transition-colors ${
                      isSelected
                        ? 'bg-slate-100 dark:bg-slate-800'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.name}
                        className="h-10 w-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <div
                        className={`h-10 w-10 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${roleStyle.avatar}`}
                      >
                        {member.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {member.name}
                          </span>
                          {member.verified ? (
                            <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
                          ) : (
                            <Clock className="h-3 w-3 text-amber-500 shrink-0" />
                          )}
                        </div>
                        {unread > 0 ? (
                          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white shrink-0">
                            {unread}
                          </span>
                        ) : summary?.lastMessageAt ? (
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {formatTime(summary.lastMessageAt)}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[10px] text-slate-400 font-mono">@{member.username}</span>
                        <span className="text-[10px] text-slate-300 dark:text-slate-600">·</span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {member.role}
                        </span>
                      </div>

                      {summary?.lastMessage && (
                        <p
                          className={`text-[11px] truncate mt-0.5 ${
                            unread > 0
                              ? 'text-slate-900 dark:text-slate-100 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {summary.lastMessage}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Active Chat Thread */}
        <div
          className={`flex-1 flex flex-col min-w-0 ${
            mobileShowChat ? 'flex' : 'hidden md:flex'
          }`}
        >
          {/* Chat Header */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/60 dark:bg-slate-900/60">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileShowChat(false)}
                className="md:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                title="Back to contacts"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>

              {activePeerId === 'team' ? (
                <>
                  <div className="h-9 w-9 rounded-full bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 flex items-center justify-center shrink-0">
                    <Hash className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      All Team Chat
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Shared channel for all {team.length} team members
                    </p>
                  </div>
                </>
              ) : activePeerUser ? (
                <>
                  {activePeerUser.avatarUrl ? (
                    <img
                      src={activePeerUser.avatarUrl}
                      alt={activePeerUser.name}
                      className="h-9 w-9 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div
                      className={`h-9 w-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                        roleBadgeStyles[activePeerUser.role].avatar
                      }`}
                    >
                      {activePeerUser.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {activePeerUser.name}
                      </h2>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          roleBadgeStyles[activePeerUser.role].pill
                        }`}
                      >
                        {roleBadgeStyles[activePeerUser.role].label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      @{activePeerUser.username}
                    </p>
                  </div>
                </>
              ) : null}
            </div>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/40 dark:bg-slate-950/30">
            {loadingMessages ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading messages...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2 text-slate-400">
                <MessageSquare className="h-8 w-8 opacity-40" />
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  No messages yet
                </p>
                <p className="text-[11px] max-w-xs">
                  {activePeerId === 'team'
                    ? 'Send a message to start a discussion with the whole team.'
                    : `Say hi to ${activePeerUser?.name || 'your teammate'} below!`}
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderId === user.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] text-slate-400">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        {isMine ? 'You' : `${msg.senderName} (@${msg.senderUsername})`}
                      </span>
                      {!isMine && (
                        <>
                          <span>·</span>
                          <span>{msg.senderRole}</span>
                        </>
                      )}
                      <span>·</span>
                      <span>{formatTime(msg.createdAt)}</span>
                    </div>

                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words shadow-2xs ${
                        isMine
                          ? 'bg-slate-900 text-white dark:bg-indigo-600 dark:text-white rounded-br-sm'
                          : 'bg-white text-slate-800 border border-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700 rounded-bl-sm'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Message Composer */}
          <form
            onSubmit={handleSendMessage}
            className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                activePeerId === 'team'
                  ? 'Message #All Team Chat...'
                  : `Message ${activePeerUser?.name || 'teammate'}...`
              }
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-slate-900 dark:focus:border-slate-300"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Info,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  Reply,
  Search,
  Send,
  Shield,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/../supabase/client";
import {
  createGroupConversationAction,
  getConversationMembersAction,
  getConversationsAction,
  getMessagesAction,
  getMessagingContactsAction,
  manageGroupMemberAction,
  sendMessageAction,
  updateGroupSettingsAction,
  type ConversationMember,
  type ConversationSummary,
  type MessageItem,
  type MessagingContact,
} from "@/app/dashboard/workspaces/messaging-actions";
import { EmployeeAvatar, EmptyState } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";
import { cn } from "@/lib/utils";

export function MessagingCenter({
  grant,
  currentUserId,
  initialConversations,
  departments,
  projects,
}: {
  grant: WorkspaceGrant;
  currentUserId: string;
  initialConversations: ConversationSummary[];
  departments: { id: string; name: string }[];
  projects: { id: string; name: string }[];
}) {
  const [conversations, setConversations] = useState<ConversationSummary[]>(initialConversations);
  const [activeId, setActiveId] = useState<string | null>(initialConversations[0]?.id ?? null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [members, setMembers] = useState<ConversationMember[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [convSearch, setConvSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "direct" | "group">("all");
  const [showInfo, setShowInfo] = useState(true);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);

  // Create conversation / group modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createKind, setCreateKind] = useState<"direct" | "group" | "department" | "project">("direct");
  const [createTitle, setCreateTitle] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createDeptId, setCreateDeptId] = useState(departments[0]?.id ?? "");
  const [createProjId, setCreateProjId] = useState(projects[0]?.id ?? "");
  const [createAnnouncementsOnly, setCreateAnnouncementsOnly] = useState(false);
  const [contacts, setContacts] = useState<MessagingContact[]>([]);
  const [contactSearch, setContactSearch] = useState("");
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  // Add member modal
  const [addMemberOpen, setAddMemberOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const canCreateGroup = ["executive", "hr", "management", "team"].includes(grant.workspace);
  const activeConv = conversations.find((c) => c.id === activeId) ?? null;

  const refreshConversations = useCallback(async () => {
    const res = await getConversationsAction(grant.organization_id);
    if (!res.error) setConversations(res.conversations);
  }, [grant.organization_id]);

  const loadActiveConversation = useCallback(
    async (convId: string) => {
      setLoadingMsgs(true);
      const [msgRes, memRes] = await Promise.all([
        getMessagesAction(grant.organization_id, convId),
        getConversationMembersAction(grant.organization_id, convId),
      ]);
      setLoadingMsgs(false);
      if (msgRes.error) toast.error(msgRes.error);
      else setMessages(msgRes.messages);
      if (!memRes.error) setMembers(memRes.members);
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c)));
    },
    [grant.organization_id]
  );

  useEffect(() => {
    if (activeId) {
      void loadActiveConversation(activeId);
    }
  }, [activeId, loadActiveConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Realtime subscription for the active conversation
  useEffect(() => {
    if (!activeId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`prolx-conv-${activeId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "prolx_messages",
          filter: `conversation_id=eq.${activeId}`,
        },
        () => {
          void loadActiveConversation(activeId);
          void refreshConversations();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeId, loadActiveConversation, refreshConversations]);

  // Load scoped contacts when opening modal
  useEffect(() => {
    if (!createOpen && !addMemberOpen) return;
    const t = setTimeout(async () => {
      const res = await getMessagingContactsAction(grant.organization_id, grant.workspace, contactSearch);
      if (res.error) toast.error(res.error);
      else setContacts(res.contacts);
    }, 150);
    return () => clearTimeout(t);
  }, [createOpen, addMemberOpen, contactSearch, grant.organization_id, grant.workspace]);

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (kindFilter === "direct" && c.kind !== "direct") return false;
      if (kindFilter === "group" && c.kind === "direct") return false;
      const q = convSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.last_message ?? "").toLowerCase().includes(q)
      );
    });
  }, [conversations, kindFilter, convSearch]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId || !body.trim() || sending) return;
    setSending(true);
    const res = await sendMessageAction({
      orgId: grant.organization_id,
      conversationId: activeId,
      body: body.trim(),
      replyToId: replyTo?.id ?? null,
    });
    setSending(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      setBody("");
      setReplyTo(null);
      await loadActiveConversation(activeId);
      await refreshConversations();
    }
  }

  async function handleCreateConversation(e: React.FormEvent) {
    e.preventDefault();
    if (selectedContactIds.length === 0 && createKind === "direct") {
      toast.error("Select a contact to message.");
      return;
    }
    const title =
      createKind === "direct"
        ? contacts.find((c) => c.id === selectedContactIds[0])?.full_name || "Direct Message"
        : createTitle.trim();

    if (!title) {
      toast.error("Provide a group name.");
      return;
    }

    setCreating(true);
    const res = await createGroupConversationAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      title,
      kind: createKind,
      memberIds: selectedContactIds,
      departmentId: createKind === "department" ? createDeptId || null : null,
      projectId: createKind === "project" ? createProjId || null : null,
      description: createDesc || null,
      announcementsOnly: createAnnouncementsOnly,
    });
    setCreating(false);

    if (res.error) {
      toast.error(res.error);
    } else if (res.conversationId) {
      toast.success(createKind === "direct" ? "Conversation opened." : "Group created.");
      setCreateOpen(false);
      setCreateTitle("");
      setCreateDesc("");
      setSelectedContactIds([]);
      await refreshConversations();
      setActiveId(res.conversationId);
      setMobileShowChat(true);
    }
  }

  const isGroupAdmin = activeConv && ["owner", "admin"].includes(activeConv.my_role);
  const canPost = activeConv && (!activeConv.announcements_only || isGroupAdmin);

  return (
    <div className="flex h-[calc(100vh-13rem)] min-h-[540px] overflow-hidden rounded-2xl border bg-card shadow-sm">
      {/* Left Panel: Conversation List */}
      <aside className={cn("w-full flex-col border-r md:flex md:w-80 lg:w-84", mobileShowChat ? "hidden" : "flex")}>
        <div className="border-b p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Conversations</h2>
            <Button
              size="sm"
              onClick={() => {
                setCreateKind(canCreateGroup ? "group" : "direct");
                setSelectedContactIds([]);
                setContactSearch("");
                setCreateOpen(true);
              }}
              className="h-8 bg-[#008C83] px-2.5 text-xs text-white hover:bg-[#00736B]"
            >
              <Plus size={13} className="mr-1" />
              {canCreateGroup ? "New Chat / Group" : "New Message"}
            </Button>
          </div>
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder="Search conversations..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          <div className="flex gap-1">
            {(["all", "direct", "group"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={cn(
                  "flex-1 rounded-md py-1 text-[11px] font-medium capitalize transition-colors",
                  kindFilter === k ? "bg-[#008C83]/10 text-[#008C83]" : "text-muted-foreground hover:bg-muted"
                )}
              >
                {k === "all" ? "All" : k === "direct" ? "Direct" : "Groups"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y">
          {filteredConversations.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No conversations yet. Start a chat with an authorized colleague.
            </div>
          ) : (
            filteredConversations.map((c) => {
              const active = c.id === activeId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setActiveId(c.id);
                    setMobileShowChat(true);
                  }}
                  className={cn(
                    "flex w-full items-start gap-3 p-3.5 text-left transition-colors",
                    active ? "bg-[#008C83]/10" : "hover:bg-muted/40"
                  )}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#008C83]/15 text-[#008C83]">
                    {c.kind === "direct" ? <MessageSquare size={15} /> : <Users size={15} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-foreground">{c.title}</p>
                      {c.unread_count > 0 && (
                        <span className="rounded-full bg-[#008C83] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {c.unread_count}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {c.last_message || `${c.member_count} members · ${c.kind}`}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Center Panel: Active Conversation */}
      <main className={cn("flex-1 flex-col min-w-0", mobileShowChat ? "flex" : "hidden md:flex")}>
        {!activeConv ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <EmptyState
              icon={MessageSquare}
              title="Select a conversation"
              description="Choose a thread from the left or start a new authorized conversation."
            />
          </div>
        ) : (
          <>
            <header className="flex items-center justify-between border-b px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Button
                  size="icon"
                  variant="ghost"
                  className="md:hidden"
                  onClick={() => setMobileShowChat(false)}
                  aria-label="Back to conversations"
                >
                  <ArrowLeft size={16} />
                </Button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-foreground">{activeConv.title}</h3>
                    {activeConv.announcements_only && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        Announcements
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {activeConv.kind === "direct" ? "Direct Message" : `${activeConv.member_count} members · ${activeConv.kind}`}
                  </p>
                </div>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setShowInfo((s) => !s)} aria-label="Conversation info">
                <Info size={16} />
              </Button>
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/10">
              {loadingMsgs ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-5 w-5 animate-spin text-[#008C83]" />
                </div>
              ) : messages.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted-foreground">
                  No messages yet. Say hello to start the conversation.
                </p>
              ) : (
                messages.map((m) => {
                  const quoted = m.reply_to_id ? messages.find((x) => x.id === m.reply_to_id) : null;
                  return (
                    <div key={m.id} className={cn("group flex gap-2.5", m.is_own ? "flex-row-reverse" : "flex-row")}>
                      {!m.is_own && <EmployeeAvatar name={m.sender_name} src={m.sender_avatar} size="sm" />}
                      <div className={cn("max-w-[75%] space-y-1", m.is_own ? "items-end" : "items-start")}>
                        {!m.is_own && <p className="text-[11px] font-medium text-muted-foreground">{m.sender_name}</p>}
                        {quoted && (
                          <div className="rounded-lg border-l-2 border-[#008C83] bg-muted/60 px-2.5 py-1 text-[11px] text-muted-foreground">
                            <span className="font-semibold">{quoted.sender_name}:</span> {quoted.body}
                          </div>
                        )}
                        <div className="flex items-end gap-1.5">
                          <div
                            className={cn(
                              "rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow-sm",
                              m.is_own
                                ? "bg-[#008C83] text-white rounded-br-sm"
                                : "border bg-card text-foreground rounded-bl-sm"
                            )}
                          >
                            {m.body}
                          </div>
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            aria-label="Reply"
                            className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground transition-opacity"
                          >
                            <Reply size={12} />
                          </button>
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <footer className="border-t p-3">
              {replyTo && (
                <div className="mb-2 flex items-center justify-between rounded-lg bg-muted/50 px-3 py-1.5 text-xs">
                  <span className="truncate text-muted-foreground">
                    Replying to <strong>{replyTo.sender_name}</strong>: {replyTo.body}
                  </span>
                  <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                    <X size={13} />
                  </button>
                </div>
              )}
              {canPost ? (
                <form onSubmit={handleSend} className="flex items-center gap-2">
                  <Input
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Write a message..."
                    className="h-9 flex-1 text-xs"
                    disabled={sending}
                  />
                  <Button type="submit" size="sm" disabled={sending || !body.trim()} className="h-9 bg-[#008C83] text-white hover:bg-[#00736B]">
                    {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  </Button>
                </form>
              ) : (
                <p className="text-center text-xs text-muted-foreground">
                  Only group administrators can post in this announcements channel.
                </p>
              )}
            </footer>
          </>
        )}
      </main>

      {/* Right Panel: Group / Contact Info */}
      {showInfo && activeConv && (
        <aside className="hidden w-72 flex-col border-l bg-muted/10 lg:flex">
          <div className="border-b p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Conversation Details</h4>
            <p className="mt-1 text-sm font-semibold text-foreground">{activeConv.title}</p>
            {activeConv.description && (
              <p className="mt-1 text-xs text-muted-foreground">{activeConv.description}</p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Members ({members.length})</span>
              {activeConv.kind !== "direct" && isGroupAdmin && (
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setAddMemberOpen(true)}>
                  <UserPlus size={12} className="mr-1" /> Add
                </Button>
              )}
            </div>
            <div className="space-y-2">
              {members.map((m) => (
                <div key={m.profile_id} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <EmployeeAvatar name={m.full_name} src={m.avatar_url} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{m.full_name}</p>
                      <p className="text-[10px] capitalize text-muted-foreground">{m.role}</p>
                    </div>
                  </div>
                  {activeConv.kind !== "direct" && isGroupAdmin && m.profile_id !== currentUserId && m.role !== "owner" && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await manageGroupMemberAction({
                          orgId: grant.organization_id,
                          workspace: grant.workspace,
                          conversationId: activeConv.id,
                          action: "remove",
                          profileId: m.profile_id,
                        });
                        if (res.error) toast.error(res.error);
                        else {
                          toast.success("Member removed.");
                          void loadActiveConversation(activeConv.id);
                          void refreshConversations();
                        }
                      }}
                      title="Remove member"
                      className="text-muted-foreground hover:text-red-600"
                    >
                      <UserMinus size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {activeConv.kind !== "direct" && (
              <div className="space-y-2 border-t pt-4">
                {isGroupAdmin && (
                  <>
                    <label className="flex items-center justify-between text-xs font-medium">
                      <span>Announcements Only</span>
                      <Switch
                        checked={activeConv.announcements_only}
                        onCheckedChange={async (checked) => {
                          const res = await updateGroupSettingsAction({
                            orgId: grant.organization_id,
                            conversationId: activeConv.id,
                            title: activeConv.title,
                            description: activeConv.description ?? "",
                            announcementsOnly: checked,
                          });
                          if (res.error) toast.error(res.error);
                          else void refreshConversations();
                        }}
                      />
                    </label>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full justify-start text-xs text-red-600"
                      onClick={async () => {
                        const res = await manageGroupMemberAction({
                          orgId: grant.organization_id,
                          workspace: grant.workspace,
                          conversationId: activeConv.id,
                          action: "archive",
                        });
                        if (res.error) toast.error(res.error);
                        else {
                          toast.success("Group archived.");
                          setActiveId(null);
                          void refreshConversations();
                        }
                      }}
                    >
                      <Archive size={13} className="mr-1.5" />
                      Archive Group
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full justify-start text-xs text-muted-foreground"
                  onClick={async () => {
                    const res = await manageGroupMemberAction({
                      orgId: grant.organization_id,
                      workspace: grant.workspace,
                      conversationId: activeConv.id,
                      action: "leave",
                    });
                    if (res.error) toast.error(res.error);
                    else {
                      toast.success("Left conversation.");
                      setActiveId(null);
                      void refreshConversations();
                    }
                  }}
                >
                  <LogOut size={13} className="mr-1.5" />
                  Leave Conversation
                </Button>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* New Chat / Group Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{canCreateGroup ? "Start Conversation or Group" : "New Direct Message"}</DialogTitle>
            <DialogDescription>
              Only contacts within your authorized organization scope are shown.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateConversation} className="space-y-4">
            {canCreateGroup && (
              <div className="grid grid-cols-4 gap-1.5">
                {(["direct", "group", "department", "project"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setCreateKind(k);
                      setSelectedContactIds([]);
                    }}
                    className={cn(
                      "rounded-lg border py-1.5 text-xs font-semibold capitalize",
                      createKind === k ? "border-[#008C83] bg-[#008C83]/10 text-[#008C83]" : "text-muted-foreground"
                    )}
                  >
                    {k}
                  </button>
                ))}
              </div>
            )}

            {createKind !== "direct" && (
              <>
                <div>
                  <Label htmlFor="grp-title">Group Name</Label>
                  <Input id="grp-title" required value={createTitle} onChange={(e) => setCreateTitle(e.target.value)} placeholder="e.g. Design & Creative Sync" className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="grp-desc">Description (optional)</Label>
                  <Input id="grp-desc" value={createDesc} onChange={(e) => setCreateDesc(e.target.value)} className="mt-1" />
                </div>
                {createKind === "department" && departments.length > 0 && (
                  <div>
                    <Label htmlFor="grp-dept">Department</Label>
                    <select id="grp-dept" value={createDeptId} onChange={(e) => setCreateDeptId(e.target.value)} className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm">
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                  </div>
                )}
                {createKind === "project" && projects.length > 0 && (
                  <div>
                    <Label htmlFor="grp-proj">Project</Label>
                    <select id="grp-proj" value={createProjId} onChange={(e) => setCreateProjId(e.target.value)} className="mt-1 h-9 w-full rounded-md border bg-background px-2.5 text-sm">
                      {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                )}
                <label className="flex items-center justify-between text-xs font-medium">
                  <span>Announcements Only (only admins can post)</span>
                  <Switch checked={createAnnouncementsOnly} onCheckedChange={setCreateAnnouncementsOnly} />
                </label>
              </>
            )}

            <div>
              <Label>Select Authorized {createKind === "direct" ? "Recipient" : "Participants"}</Label>
              <Input
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Search authorized contacts..."
                className="mt-1 h-8 text-xs"
              />
              <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border divide-y">
                {contacts.length === 0 ? (
                  <p className="p-3 text-xs text-muted-foreground">No authorized contacts match your search.</p>
                ) : (
                  contacts.map((c) => {
                    const checked = selectedContactIds.includes(c.id);
                    return (
                      <label key={c.id} className="flex cursor-pointer items-center gap-2.5 p-2.5 text-xs hover:bg-muted/40">
                        <input
                          type={createKind === "direct" ? "radio" : "checkbox"}
                          name="contactPick"
                          checked={checked}
                          onChange={() => {
                            if (createKind === "direct") setSelectedContactIds([c.id]);
                            else if (checked) setSelectedContactIds(selectedContactIds.filter((x) => x !== c.id));
                            else setSelectedContactIds([...selectedContactIds, c.id]);
                          }}
                          className="accent-[#008C83]"
                        />
                        <EmployeeAvatar name={c.full_name} src={c.avatar_url} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-foreground">{c.full_name}</p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {c.designation || c.role_label} {c.department_name ? `· ${c.department_name}` : ""}
                          </p>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={creating} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                {creating && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                {createKind === "direct" ? "Start Chat" : "Create Group"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Member Modal */}
      <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Member to {activeConv?.title}</DialogTitle>
            <DialogDescription>Select an authorized colleague to add to this group.</DialogDescription>
          </DialogHeader>
          <Input
            value={contactSearch}
            onChange={(e) => setContactSearch(e.target.value)}
            placeholder="Search contacts..."
            className="h-8 text-xs"
          />
          <div className="max-h-60 overflow-y-auto rounded-xl border divide-y">
            {contacts
              .filter((c) => !members.some((m) => m.profile_id === c.id))
              .map((c) => (
                <div key={c.id} className="flex items-center justify-between p-2.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <EmployeeAvatar name={c.full_name} src={c.avatar_url} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.full_name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{c.role_label}</p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      if (!activeConv) return;
                      const res = await manageGroupMemberAction({
                        orgId: grant.organization_id,
                        workspace: grant.workspace,
                        conversationId: activeConv.id,
                        action: "add",
                        profileId: c.id,
                      });
                      if (res.error) toast.error(res.error);
                      else {
                        toast.success(`${c.full_name} added.`);
                        setAddMemberOpen(false);
                        void loadActiveConversation(activeConv.id);
                        void refreshConversations();
                      }
                    }}
                  >
                    Add
                  </Button>
                </div>
              ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}


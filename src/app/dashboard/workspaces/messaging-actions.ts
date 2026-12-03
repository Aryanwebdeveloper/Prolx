"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/../supabase/server";
import { createServiceClient } from "@/lib/prolx-os/supabase-admin";

export type MessagingContact = {
  id: string;
  full_name: string;
  email: string | null;
  avatar_url: string | null;
  designation: string | null;
  department_id: string | null;
  department_name: string | null;
  role_label: string;
};

export type ConversationSummary = {
  id: string;
  title: string;
  kind: string;
  description: string | null;
  announcements_only: boolean;
  department_id: string | null;
  project_id: string | null;
  last_message: string | null;
  updated_at: string;
  member_count: number;
  unread_count: number;
  my_role: string;
};

export type MessageItem = {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string | null;
  body: string;
  reply_to_id: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  is_own: boolean;
  created_at: string;
};

export type ConversationMember = {
  profile_id: string;
  full_name: string;
  email: string | null;
  avatar_url: string | null;
  role: string;
  joined_at: string;
};

export async function getMessagingContactsAction(orgId: string, workspace: string, search = "") {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prolx_messaging_contacts", {
    p_org: orgId,
    p_workspace: workspace,
    p_search: search,
  });
  if (error) return { contacts: [] as MessagingContact[], error: error.message };
  return { contacts: (data ?? []) as MessagingContact[] };
}

export async function getConversationsAction(orgId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prolx_conversations", { p_org: orgId });
  if (error) return { conversations: [] as ConversationSummary[], error: error.message };
  return { conversations: (data ?? []) as ConversationSummary[] };
}

export async function getMessagesAction(orgId: string, conversationId: string) {
  const supabase = await createClient();
  const [msgsRes] = await Promise.all([
    supabase.rpc("prolx_messages", { p_org: orgId, p_conversation: conversationId }),
    supabase.rpc("prolx_mark_conversation_read", { p_org: orgId, p_conversation: conversationId }),
  ]);
  if (msgsRes.error) return { messages: [] as MessageItem[], error: msgsRes.error.message };
  return { messages: (msgsRes.data ?? []) as MessageItem[] };
}

export async function getConversationMembersAction(orgId: string, conversationId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { members: [] as ConversationMember[], error: "Session expired." };

  // Verify caller is an active member
  const { data: membership } = await supabase
    .from("prolx_conversation_members")
    .select("profile_id")
    .eq("conversation_id", conversationId)
    .eq("profile_id", user.id)
    .is("removed_at", null)
    .maybeSingle();

  if (!membership) return { members: [] as ConversationMember[], error: "Access denied." };

  const admin = createServiceClient();
  const { data } = await admin
    .from("prolx_conversation_members")
    .select("profile_id, role, joined_at, profiles(full_name, email, avatar_url)")
    .eq("conversation_id", conversationId)
    .is("removed_at", null)
    .order("joined_at", { ascending: true });

  const members: ConversationMember[] = (data ?? []).map((row: any) => ({
    profile_id: row.profile_id,
    full_name: row.profiles?.full_name || row.profiles?.email || "Member",
    email: row.profiles?.email ?? null,
    avatar_url: row.profiles?.avatar_url ?? null,
    role: row.role || "member",
    joined_at: row.joined_at,
  }));

  return { members };
}

export async function createGroupConversationAction(params: {
  orgId: string;
  workspace: string;
  title: string;
  kind: "direct" | "group" | "department" | "project" | "client";
  memberIds: string[];
  departmentId?: string | null;
  projectId?: string | null;
  description?: string | null;
  announcementsOnly?: boolean;
}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prolx_create_group_conversation", {
    p_org: params.orgId,
    p_workspace: params.workspace,
    p_title: params.title,
    p_kind: params.kind,
    p_member_ids: params.memberIds,
    p_department_id: params.departmentId ?? null,
    p_project_id: params.projectId ?? null,
    p_description: params.description ?? null,
    p_announcements_only: params.announcementsOnly ?? false,
  });

  if (error) return { error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { conversationId: data as string, success: "Conversation created." };
}

export async function sendMessageAction(params: {
  orgId: string;
  conversationId: string;
  body: string;
  replyToId?: string | null;
}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prolx_send_message", {
    p_org: params.orgId,
    p_conversation: params.conversationId,
    p_body: params.body,
  });
  if (error) return { error: error.message };

  if (params.replyToId && data) {
    const admin = createServiceClient();
    await admin.from("prolx_messages").update({ reply_to_id: params.replyToId }).eq("id", data);
  }

  return { messageId: data as string };
}

export async function manageGroupMemberAction(params: {
  orgId: string;
  workspace: string;
  conversationId: string;
  action: "add" | "remove" | "role" | "leave" | "archive";
  profileId?: string | null;
  role?: "admin" | "member";
}) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("prolx_manage_group_member", {
    p_org: params.orgId,
    p_workspace: params.workspace,
    p_conversation: params.conversationId,
    p_action: params.action,
    p_profile: params.profileId ?? null,
    p_role: params.role ?? "member",
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { success: "Group updated." };
}

export async function updateGroupSettingsAction(params: {
  orgId: string;
  conversationId: string;
  title: string;
  description: string;
  announcementsOnly: boolean;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Session expired." };

  const admin = createServiceClient();
  const { data: member } = await admin
    .from("prolx_conversation_members")
    .select("role")
    .eq("conversation_id", params.conversationId)
    .eq("profile_id", user.id)
    .is("removed_at", null)
    .maybeSingle();

  if (!member || !["owner", "admin"].includes(member.role)) {
    return { error: "Only group owners or admins can update group settings." };
  }

  const { error } = await admin
    .from("prolx_conversations")
    .update({
      title: params.title.trim(),
      description: params.description.trim() || null,
      announcements_only: params.announcementsOnly,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.conversationId)
    .eq("organization_id", params.orgId);

  if (error) return { error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { success: "Group settings saved." };
}


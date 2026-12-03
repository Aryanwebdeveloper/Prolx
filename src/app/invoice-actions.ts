"use server";

import { createClient } from "../../supabase/server";
import { revalidatePath } from "next/cache";
import { notifyAdminEvent } from "@/lib/email";

export async function getInvoices(filter?: {
  status?: string;
  clientId?: string;
  search?: string;
}) {
  const supabase = await createClient();
  let query = supabase
    .from("invoices")
    .select(
      `*, 
       client:profiles!invoices_client_id_fkey(id, full_name, email, avatar_url),
       creator:profiles!invoices_created_by_fkey(id, full_name, email),
       invoice_items(*)`
    )
    .order("created_at", { ascending: false });

  if (filter?.status && filter.status !== "all") {
    query = query.eq("status", filter.status);
  }
  if (filter?.clientId) {
    query = query.eq("client_id", filter.clientId);
  }

  const { data, error } = await query;
  return { data, error };
}

export async function getClientInvoices(clientId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select(`*, invoice_items(*), creator:profiles!invoices_created_by_fkey(id, full_name, email)`)
    .eq("client_id", clientId)
    .order("created_at", { ascending: false });
  return { data, error };
}

export async function getInvoiceById(invoiceId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select(
      `*, 
       client:profiles!invoices_client_id_fkey(id, full_name, email, avatar_url),
       creator:profiles!invoices_created_by_fkey(id, full_name, email),
       invoice_items(*)`
    )
    .eq("id", invoiceId)
    .single();
  return { data, error };
}

export async function createInvoice(payload: {
  client_id: string;
  due_date?: string;
  issue_date?: string;
  notes?: string;
  tax_rate?: number;
  discount?: number;
  items: Array<{
    description: string;
    quantity: number;
    unit_price: number;
  }>;
}, workspace: "executive" | "finance" = "executive") {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prolx_save_invoice", { p_workspace: workspace, p_id: null, p_changes: payload });
  revalidatePath("/dashboard");
  return { data: data?.invoice ?? null, error, invoiceId: data?.invoice?.id };
}

export async function updateInvoice(
  invoiceId: string,
  payload: {
    status?: "draft" | "sent" | "paid" | "overdue" | "cancelled";
    before?: "draft" | "sent" | "paid" | "overdue" | "cancelled";
    due_date?: string;
    notes?: string;
    tax_rate?: number;
    discount?: number;
    pdf_url?: string;
    items?: Array<{
      description: string;
      quantity: number;
      unit_price: number;
    }>;
  },
  workspace: "executive" | "finance" = "executive",
) {
  const supabase = await createClient();

  const { data: result, error } = await supabase.rpc("prolx_save_invoice", { p_workspace: workspace, p_id: invoiceId, p_changes: payload });
  const data = result?.invoice ?? null;

  if (!error && data && result.newly_paid) {
    try {
      let clientName: string | null = null;
      let clientEmail: string | null = null;
      if (data.client_id) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name, email")
          .eq("id", data.client_id)
          .maybeSingle();
        clientName = profile?.full_name || null;
        clientEmail = profile?.email || null;
      }

      await notifyAdminEvent({
        eventTitle: `Payment Confirmed — ${data.id}`,
        categoryBadge: "Payment Confirmed",
        intro: `Invoice ${data.id} has been marked as Paid in the PROLX portal.`,
        fields: [
          { label: "Invoice ID", value: data.id },
          { label: "Client Name", value: clientName || "Client Profile" },
          { label: "Client Email", value: clientEmail },
          { label: "Total Amount", value: String(data.total ?? "") },
          { label: "Due Date", value: data.due_date || null },
          { label: "Status", value: "Paid" },
        ],
        replyTo: clientEmail || undefined,
        adminDashboardPath: "/dashboard",
      });
    } catch (mailErr) {
      console.error("[PROLX Email] invoice payment notification failure:", mailErr);
    }
  }

  revalidatePath("/dashboard");
  return { data, error };
}

export async function deleteInvoice(invoiceId: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("invoices")
    .delete()
    .eq("id", invoiceId);
  revalidatePath("/dashboard");
  return { error };
}

export async function getInvoiceStats() {
  const supabase = await createClient();
  const [allRes, paidRes, unpaidRes, overdueRes] = await Promise.all([
    supabase.from("invoices").select("total"),
    supabase.from("invoices").select("total").eq("status", "paid"),
    supabase.from("invoices").select("total").eq("status", "sent"),
    supabase.from("invoices").select("total").eq("status", "overdue"),
  ]);

  const sum = (items: { total: number }[]) =>
    items?.reduce((s, i) => s + Number(i.total), 0) || 0;

  return {
    total: allRes.data?.length || 0,
    paid: paidRes.data?.length || 0,
    unpaid: unpaidRes.data?.length || 0,
    overdue: overdueRes.data?.length || 0,
    revenue: sum(paidRes.data as { total: number }[] || []),
    outstanding: sum(unpaidRes.data as { total: number }[] || []) + sum(overdueRes.data as { total: number }[] || []),
  };
}

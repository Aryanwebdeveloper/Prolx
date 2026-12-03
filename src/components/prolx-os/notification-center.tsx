"use client";

import { useState } from "react";
import { Bell, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mutateWorkspace } from "@/app/dashboard/workspaces/actions";

export type NotificationItem = {
  id: string;
  title: string;
  body: string | null;
  category: string;
  is_read: boolean;
  created_at: string;
};

export function NotificationCenter({
  orgId,
  workspace,
  items,
}: {
  orgId: string;
  workspace: string;
  items: NotificationItem[];
}) {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());

  const unreadCount = items.filter((i) => !i.is_read && !readIds.has(i.id)).length;

  async function markRead(id: string) {
    setReadIds((prev) => new Set(prev).add(id));
    const fd = new FormData();
    fd.set("org", orgId);
    fd.set("workspace", workspace);
    fd.set("intent", "notification-read");
    fd.set("id", id);
    await mutateWorkspace({}, fd);
  }

  return (
    <div className="relative">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
        className="relative"
      >
        <Bell size={16} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </Button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border bg-background p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between border-b pb-2">
            <span className="text-sm font-semibold">Notifications</span>
            <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          {items.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">No notifications yet.</p>
          ) : (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {items.map((item) => {
                const isRead = item.is_read || readIds.has(item.id);
                return (
                  <li key={item.id} className={`rounded-lg border p-2.5 text-xs ${isRead ? "opacity-65" : "bg-emerald-50/40 dark:bg-emerald-950/30"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold">{item.title}</p>
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => markRead(item.id)}
                          className="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 hover:underline dark:text-emerald-300"
                          title="Mark as read"
                        >
                          <Check size={12} aria-hidden="true" /> Read
                        </button>
                      )}
                    </div>
                    {item.body && <p className="mt-1 text-muted-foreground">{item.body}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}


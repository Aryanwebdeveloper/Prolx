"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type CommandItem = {
  id: string;
  label: string;
  href: string;
};

export function CommandSearch({ items }: { items: CommandItem[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filtered = items.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} className="hidden gap-2 text-muted-foreground md:inline-flex">
        <Search size={14} aria-hidden="true" />
        <span>Jump to...</span>
        <kbd className="rounded bg-muted px-1.5 py-0.5 text-[10px]">Ctrl+K</kbd>
      </Button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-20" onClick={() => setOpen(false)}>
          <div className="w-full max-w-md rounded-xl border bg-background p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <Input
              autoFocus
              placeholder="Search workspace sections..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
              {filtered.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      router.push(item.href);
                    }}
                    className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    {item.label}
                  </button>
                </li>
              ))}
              {filtered.length === 0 && <li className="px-3 py-4 text-center text-xs text-muted-foreground">No matching sections.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}


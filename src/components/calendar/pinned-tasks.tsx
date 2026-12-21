"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Circle, CircleCheck, Pin, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { sb, unwrap } from "@/hooks/supabase";
import { useWorkspace } from "@/hooks/use-workspace";
import { cn, formatDateTime } from "@/lib/utils";

interface PinnedRow {
  id: string;
  title: string;
  is_done: boolean;
  completed_at: string | null;
  position: number;
  created_at: string;
}

const OPEN_KEY = "lex-painel-fixadas";

/**
 * Tarefas fixadas: importantes, sem data. Ficam no topo do painel de Tarefas até serem
 * concluídas (não aparecem no calendário nem vão para o Google Agenda).
 */
export function PinnedTasks() {
  const qc = useQueryClient();
  const { organization, userId } = useWorkspace();
  const key = ["pinned-tasks", organization.id];
  const { data: rows = [] } = useQuery({
    queryKey: key,
    queryFn: async () =>
      unwrap(await sb().from("pinned_tasks").select("*").eq("organization_id", organization.id).order("position").order("created_at")) as PinnedRow[],
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["pinned-tasks"] });
  const onError = (e: Error) => toast.error("Não foi possível salvar a tarefa fixada", { description: e.message });

  const add = useMutation({
    mutationFn: async (title: string) =>
      unwrap(
        await sb()
          .from("pinned_tasks")
          .insert({ organization_id: organization.id, user_id: userId, title, position: Math.max(0, ...rows.map((r) => r.position)) + 1 })
          .select("id"),
      ),
    onSuccess: refresh,
    onError,
  });
  const update = useMutation({
    mutationFn: async ({ id, ...patch }: Partial<PinnedRow> & { id: string }) => unwrap(await sb().from("pinned_tasks").update(patch).eq("id", id).select("id")),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: async (id: string) => unwrap(await sb().from("pinned_tasks").delete().eq("id", id).select("id")),
    onSuccess: refresh,
    onError,
  });

  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem(OPEN_KEY) !== "0";
    } catch {
      return true;
    }
  });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  const pending = rows.filter((r) => !r.is_done);
  const done = rows.filter((r) => r.is_done).sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));

  function toggleOpen() {
    setOpen((v) => {
      try {
        window.localStorage.setItem(OPEN_KEY, v ? "0" : "1");
      } catch {
        // sem armazenamento local
      }
      return !v;
    });
  }

  function submit() {
    const t = title.trim();
    if (!t) return;
    setTitle("");
    add.mutate(t.slice(0, 500));
  }

  function toggleDone(r: PinnedRow) {
    update.mutate({ id: r.id, is_done: !r.is_done, completed_at: r.is_done ? null : new Date().toISOString() });
  }

  const item = (r: PinnedRow) => (
    <li key={r.id} className="group flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-accent/60">
      <button
        type="button"
        onClick={() => toggleDone(r)}
        className={cn("mt-0.5 shrink-0 text-muted-foreground hover:text-primary", r.is_done && "text-emerald-600")}
        aria-label={r.is_done ? "Reabrir" : "Marcar como concluída"}
        title={r.is_done ? "Reabrir" : "Concluir"}
      >
        {r.is_done ? <CircleCheck className="size-[18px]" /> : <Circle className="size-[18px]" />}
      </button>
      {editing === r.id ? (
        <Input
          autoFocus
          defaultValue={r.title}
          className="h-7 text-[13px]"
          onBlur={(e) => {
            const t = e.target.value.trim();
            setEditing(null);
            if (t && t !== r.title) update.mutate({ id: r.id, title: t.slice(0, 500) });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setEditing(null);
          }}
        />
      ) : (
        <button type="button" className="min-w-0 flex-1 text-left" onClick={() => !r.is_done && setEditing(r.id)} title={r.is_done ? r.title : "Clique para editar"}>
          <span className={cn("block whitespace-pre-wrap break-words text-[13px]", r.is_done && "text-muted-foreground line-through")}>{r.title}</span>
          {r.is_done && r.completed_at && <span className="block text-[11px] text-muted-foreground">Concluída em {formatDateTime(r.completed_at)}</span>}
        </button>
      )}
      <button
        type="button"
        onClick={() => confirm(`Apagar a tarefa fixada "${r.title}"?`) && remove.mutate(r.id)}
        className="mt-0.5 shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition hover:bg-accent hover:text-destructive group-hover:opacity-100"
        aria-label="Apagar"
        title="Apagar"
      >
        <X className="size-3.5" />
      </button>
    </li>
  );

  return (
    <section>
      <div className="flex items-center px-3 pb-1">
        <button type="button" onClick={toggleOpen} className="flex flex-1 items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          <ChevronDown className={cn("size-3.5 transition", !open && "-rotate-90")} />
          <Pin className="size-3.5 text-amber-500" /> Fixadas ({pending.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setAdding(true);
          }}
          className="rounded p-0.5 text-primary hover:bg-accent"
          aria-label="Nova tarefa fixada"
          title="Nova tarefa fixada (sem data)"
        >
          <Plus className="size-4" />
        </button>
      </div>
      {open && (
        <>
          {adding && (
            <form
              className="px-3 pb-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => {
                  submit();
                  setAdding(false);
                }}
                onKeyDown={(e) => e.key === "Escape" && setAdding(false)}
                placeholder="Tarefa fixada, sem data"
                className="h-8 text-[13px]"
              />
            </form>
          )}
          {pending.length ? (
            <ul>{pending.map(item)}</ul>
          ) : (
            !adding && (
              <button type="button" onClick={() => setAdding(true)} className="px-3 text-left text-xs text-muted-foreground hover:text-foreground">
                Tarefas importantes sem data ficam aqui até você concluir. Clique em + para criar.
              </button>
            )
          )}
          {done.length > 0 && (
            <>
              <button type="button" onClick={() => setShowDone((v) => !v)} className="flex items-center gap-1 px-3 pt-1 text-[11px] text-muted-foreground hover:text-foreground">
                <ChevronDown className={cn("size-3 transition", !showDone && "-rotate-90")} /> Fixadas concluídas ({done.length})
              </button>
              {showDone && <ul>{done.map(item)}</ul>}
            </>
          )}
        </>
      )}
    </section>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { publicEnv } from "@/lib/env";
import { openOAuthWindow, type OAuthResultMessage } from "@/lib/oauth-popup";

type Choice = { id: string; name: string; color: string | null; primary: boolean; selected: boolean };
type Choices =
  | { status: "sem-conta" }
  | { status: "permissao"; account: string | null }
  | { status: "ok"; account: string | null; calendars: Choice[] };

const OPEN_EVENT = "lex-outras-agendas";
// Na versão web, "Permitir no Google" sai do Lex; na volta, a janela de agendas abre de novo sozinha
const REOPEN = "lex-reabrir-agendas";

/** Abre a janela "Outras agendas" de qualquer lugar (menu lateral, Configurações, botão da conta). */
export const openCalendarsPicker = () => window.dispatchEvent(new Event(OPEN_EVENT));

/** Botão "Outras agendas" (Configurações → Integrações). */
export function GoogleCalendarsPicker() {
  return (
    <Button variant="outline" onClick={openCalendarsPicker}>
      <CalendarPlus /> Outras agendas
    </Button>
  );
}

/** Janela única, sempre montada: escolhe quais agendas da conta Google aparecem no Lex. */
export function GoogleCalendarsDialog() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Choices | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const waitingPermission = useRef(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/integrations/google/agendas");
      const json = (await res.json()) as Choices & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Não foi possível ler as agendas do Google");
      setData(json);
      waitingPermission.current = json.status === "permissao";
      if (json.status === "ok") setMarked(new Set(json.calendars.filter((c) => c.selected).map((c) => c.id)));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    if (sessionStorage.getItem(REOPEN)) {
      sessionStorage.removeItem(REOPEN);
      setOpen(true);
    }
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  useEffect(() => {
    if (!open) return;
    setData(null);
    void load();
    // Voltou do Google com a permissão: lê a lista de novo
    const onMessage = (e: MessageEvent<OAuthResultMessage>) => {
      if (e.origin === window.location.origin && e.data?.type === "lex-oauth" && e.data.status === "conectado") void load();
    };
    const onFocus = () => {
      if (waitingPermission.current) void load();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("focus", onFocus);
    };
  }, [open, load]);

  async function save() {
    if (data?.status !== "ok") return;
    setSaving(true);
    try {
      const calendars = data.calendars.filter((c) => !c.primary && marked.has(c.id)).map(({ id, name, color }) => ({ id, name, color }));
      const res = await fetch("/api/integrations/google/agendas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ calendars }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; received?: number };
      if (!res.ok) throw new Error(json.error ?? "Não foi possível salvar");
      toast.success("Agendas atualizadas", { description: json.received ? `${json.received} compromisso(s) trazido(s) do Google` : undefined });
      void qc.invalidateQueries({ queryKey: ["connections"] });
      void qc.invalidateQueries({ queryKey: ["events"] });
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Agendas do Google no Lex</DialogTitle>
            <DialogDescription>
              Marque as agendas que devem aparecer no calendário do Lex (pós-graduação, feriados, agendas compartilhadas). Os compromissos que você cria no Lex continuam indo para a agenda principal.
            </DialogDescription>
          </DialogHeader>

          {error ? (
            <p className="text-sm text-destructive">{error}</p>
          ) : !data ? (
            <div className="flex justify-center py-6"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          ) : data.status === "sem-conta" ? (
            <p className="text-sm text-muted-foreground">Entre com a conta Google primeiro.</p>
          ) : data.status === "permissao" ? (
            <div className="space-y-3 text-sm">
              <p>Para mostrar a lista das suas agendas, o Google pede uma permissão a mais (só ver a lista). Toque abaixo e aceite:</p>
              <Button onClick={() => {
                  if (publicEnv.webMode) sessionStorage.setItem(REOPEN, "1");
                  openOAuthWindow("google", { agendas: true });
                }}>Permitir no Google</Button>
            </div>
          ) : (
            <div className="max-h-[50vh] space-y-1 overflow-y-auto">
              {data.calendars.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-accent/50">
                  <Checkbox
                    color={c.color ?? undefined}
                    checked={c.primary || marked.has(c.id)}
                    disabled={c.primary}
                    onCheckedChange={(v) =>
                      setMarked((prev) => {
                        const next = new Set(prev);
                        if (v === true) next.add(c.id);
                        else next.delete(c.id);
                        return next;
                      })
                    }
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
                  {c.primary && <span className="text-xs text-muted-foreground">principal</span>}
                </label>
              ))}
            </div>
          )}

          {data?.status === "ok" && (
            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button disabled={saving} onClick={() => void save()}>
                {saving && <Loader2 className="animate-spin" />} Salvar
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

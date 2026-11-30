"use client";

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useConnections } from "@/hooks/use-records";
import { publicEnv } from "@/lib/env";

/** A versão web sincroniza no próprio navegador e avisa por este evento quando chegam novidades. */
export const SYNCED_EVENT = "lex-sincronizado";
const MIN_GAP = 10_000;

/**
 * Sincroniza com o Google Agenda assim que o Lex é aberto (e ao voltar para a janela ou para a
 * internet), sem precisar do botão Sincronizar, e atualiza a tela na hora.
 */
export function AutoSync() {
  const qc = useQueryClient();
  const { data: connections } = useConnections();
  const connected = !!connections?.some((c) => c.is_active);
  const busy = useRef(false);
  const last = useRef(0);

  useEffect(() => {
    const refresh = () => {
      for (const key of ["events", "connections", "dashboard"]) void qc.invalidateQueries({ queryKey: [key] });
    };
    if (publicEnv.webMode) {
      window.addEventListener(SYNCED_EVENT, refresh);
      return () => window.removeEventListener(SYNCED_EVENT, refresh);
    }
    if (!connected) return;

    async function run() {
      if (busy.current || document.visibilityState !== "visible" || Date.now() - last.current < MIN_GAP) return;
      busy.current = true;
      last.current = Date.now();
      try {
        // Falhas (sem internet, conexão expirada) já aparecem no aviso do calendário
        const res = await fetch("/api/integrations/sincronizar", { method: "POST" });
        if (res.ok) refresh();
      } catch {
        // tenta de novo na próxima vez
      } finally {
        busy.current = false;
      }
    }
    const onWake = () => void run();
    onWake();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("online", onWake);
    return () => {
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("online", onWake);
    };
  }, [qc, connected]);
  return null;
}

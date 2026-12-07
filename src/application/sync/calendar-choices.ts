import "server-only";
import { getSupabaseAdminClient } from "@/infrastructure/supabase/server";
import { listGoogleCalendars, type GoogleCalendarInfo } from "@/infrastructure/integrations/google/google-calendar";
import { isExtraCalendar, type ConnectionRow } from "@/infrastructure/integrations/types";

/**
 * Outras agendas do Google (pós-graduação, feriados, agendas compartilhadas): cada uma escolhida
 * vira uma conexão própria, que o Lex só lê. Os compromissos novos continuam indo para a principal.
 */
export interface CalendarChoice extends GoogleCalendarInfo {
  selected: boolean;
}

export type CalendarChoices =
  | { status: "sem-conta" }
  | { status: "permissao"; account: string | null }
  | { status: "ok"; account: string | null; calendars: CalendarChoice[] };

async function userConnections(userId: string) {
  const { data } = await getSupabaseAdminClient().from("calendar_connections").select("*").eq("user_id", userId).eq("provider", "google");
  const all = (data ?? []) as ConnectionRow[];
  return { main: all.find((c) => !isExtraCalendar(c)) ?? null, extras: all.filter((c) => isExtraCalendar(c)) };
}

export async function calendarChoices(userId: string): Promise<CalendarChoices> {
  const { main, extras } = await userConnections(userId);
  if (!main) return { status: "sem-conta" };
  try {
    const calendars = await listGoogleCalendars(main);
    const chosen = new Set(extras.map((c) => c.external_calendar_id));
    return {
      status: "ok",
      account: main.account_email,
      calendars: calendars.map((c) => ({ ...c, selected: c.primary || chosen.has(c.id) })),
    };
  } catch (e) {
    // Sem a permissão da lista, ou com o acesso vencido: entrar de novo no Google resolve os dois
    if (/^permissão$|expirou|expired|revoked|reconecte/i.test((e as Error).message)) return { status: "permissao", account: main.account_email };
    throw e;
  }
}

/** Grava as agendas escolhidas. Devolve as conexões novas (para a primeira leitura). */
export async function saveCalendarChoices(userId: string, chosen: { id: string; name: string; color: string | null }[]): Promise<string[]> {
  const admin = getSupabaseAdminClient();
  const { main, extras } = await userConnections(userId);
  if (!main) throw new Error("Entre com a conta Google primeiro.");
  const wanted = chosen.filter((c) => c.id && c.id !== "primary" && c.id !== main.account_email);

  // Agendas desmarcadas: some do Lex o que veio só delas
  for (const old of extras.filter((x) => !wanted.some((w) => w.id === x.external_calendar_id))) {
    const { data: links } = await admin.from("event_external_links").select("event_id").eq("connection_id", old.id);
    const ids = ((links ?? []) as { event_id: string }[]).map((l) => l.event_id);
    if (ids.length) {
      const { data: elsewhere } = await admin.from("event_external_links").select("event_id").in("event_id", ids).neq("connection_id", old.id);
      const keep = new Set(((elsewhere ?? []) as { event_id: string }[]).map((l) => l.event_id));
      const remove = ids.filter((id) => !keep.has(id));
      if (remove.length) await admin.from("events").update({ deleted_at: new Date().toISOString() }).in("id", remove).eq("source", "google");
    }
    await admin.from("calendar_connections").delete().eq("id", old.id);
  }

  const added: string[] = [];
  for (const c of wanted) {
    const existing = extras.find((x) => x.external_calendar_id === c.id);
    const fields = { calendar_name: c.name.slice(0, 200), calendar_color: c.color, is_active: true };
    if (existing) {
      await admin.from("calendar_connections").update(fields).eq("id", existing.id);
      continue;
    }
    const { data, error } = await admin
      .from("calendar_connections")
      .insert({
        ...fields,
        organization_id: main.organization_id,
        user_id: userId,
        provider: "google",
        account_email: main.account_email,
        external_calendar_id: c.id,
        access_token_enc: main.access_token_enc,
        refresh_token_enc: main.refresh_token_enc,
        token_expires_at: main.token_expires_at,
        scopes: main.scopes ?? null,
      })
      .select("id")
      .single();
    if (error) throw error;
    added.push((data as { id: string }).id);
  }
  return added;
}

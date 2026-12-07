import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ links: [] as { event_id: string; connection_id: string; external_id: string }[], pushedTo: [] as string[] }));

const EVENT = {
  id: "ev-1", organization_id: "org", title: "Aula da pós", kind: "custom", starts_at: "2026-12-01T13:00:00.000Z", ends_at: "2026-12-01T14:00:00.000Z",
  all_day: false, status: "scheduled", priority: "normal", responsible_id: "u1", created_by: "u1", deleted_at: null, is_private: false, shared_origin: null, shared_readonly: false,
  timezone: "America/Sao_Paulo", checklist: [], reminders: [], attachments: [], comments: [], attendees: [], co_responsibles: [],
};
const MAIN = { id: "principal", organization_id: "org", user_id: "u1", provider: "google", account_email: "a@example.com", external_calendar_id: "primary", is_active: true };
const EXTRA = { id: "pos", organization_id: "org", user_id: "u1", provider: "google", account_email: "a@example.com", external_calendar_id: "abc@group.calendar.google.com", is_active: true };

vi.mock("@/infrastructure/supabase/server", () => {
  const from = (table: string) => {
    const data = () => (table === "events" ? EVENT : table === "calendar_connections" ? [MAIN, EXTRA] : table === "event_external_links" ? [...state.links] : []);
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "is", "order", "limit", "update", "delete", "maybeSingle", "single", "neq", "not", "upsert"]) chain[m] = () => chain;
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: data(), error: null }).then(ok);
    return chain;
  };
  return { getSupabaseAdminClient: () => ({ from, rpc: async () => ({ data: [], error: null }) }) };
});

vi.mock("@/infrastructure/integrations/registry", () => ({
  adapterFor: () => ({
    push: async (conn: { id: string }, _e: unknown, existing?: string) => {
      state.pushedTo.push(conn.id);
      return { externalId: existing ?? "g-1", etag: null };
    },
    remove: async () => undefined,
  }),
}));

describe("outras agendas do Google", () => {
  beforeEach(() => {
    state.links = [];
    state.pushedTo = [];
  });

  it("compromisso criado no Lex vai só para a agenda principal", async () => {
    const { pushEvent } = await import("@/application/sync/calendar-sync");
    await pushEvent("ev-1");
    expect(state.pushedTo).toEqual(["principal"]);
  });

  it("compromisso trazido de outra agenda não é copiado para a principal", async () => {
    state.links = [{ event_id: "ev-1", connection_id: "pos", external_id: "x" }];
    const { pushEvent } = await import("@/application/sync/calendar-sync");
    await pushEvent("ev-1");
    expect(state.pushedTo).toEqual([]);
  });

  it("identifica a agenda principal e as extras", async () => {
    const { isExtraCalendar } = await import("@/infrastructure/integrations/types");
    expect(isExtraCalendar(MAIN as never)).toBe(false);
    expect(isExtraCalendar(EXTRA as never)).toBe(true);
    expect(isExtraCalendar({ provider: "caldav", external_calendar_id: "https://x/" })).toBe(false);
  });
});

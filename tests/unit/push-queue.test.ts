import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ links: [] as { event_id: string; connection_id: string; external_id: string }[], created: 0, updated: 0 }));

const EVENT = {
  id: "ev-1", organization_id: "org", title: "Audiência", kind: "hearing", starts_at: "2026-12-01T13:00:00.000Z", ends_at: "2026-12-01T14:00:00.000Z",
  all_day: false, status: "scheduled", priority: "high", responsible_id: "u1", created_by: "u1", deleted_at: null, is_private: false, shared_origin: null, shared_readonly: false,
  timezone: "America/Sao_Paulo", checklist: [], reminders: [], attachments: [], comments: [], attendees: [], co_responsibles: [],
};
const CONNECTION = { id: "conn-1", organization_id: "org", user_id: "u1", provider: "google", account_email: "a@example.com", is_active: true };

vi.mock("@/infrastructure/supabase/server", () => {
  const from = (table: string) => {
    const data = () => (table === "events" ? EVENT : table === "calendar_connections" ? [CONNECTION] : table === "event_external_links" ? [...state.links] : []);
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "is", "order", "limit", "update", "delete", "maybeSingle", "single", "neq", "not"]) chain[m] = () => chain;
    chain.upsert = (row: (typeof state.links)[number]) => {
      state.links = [row];
      return chain;
    };
    chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: data(), error: null }).then(ok);
    return chain;
  };
  return { getSupabaseAdminClient: () => ({ from, rpc: async () => ({ data: [{ event_id: "ev-1" }], error: null }) }) };
});

vi.mock("@/infrastructure/integrations/registry", () => ({
  adapterFor: () => ({
    push: async (_c: unknown, _e: unknown, existing?: string) => {
      await new Promise((r) => setTimeout(r, 20));
      if (existing) state.updated++;
      else state.created++;
      return { externalId: existing ?? `g-${state.created}`, etag: null };
    },
  }),
}));

describe("envio ao Google", () => {
  beforeEach(() => {
    state.links = [];
    state.created = 0;
    state.updated = 0;
  });

  it("dois envios simultâneos do mesmo compromisso criam só um evento no Google", async () => {
    const { pushEvent } = await import("@/application/sync/calendar-sync");
    await Promise.all([pushEvent("ev-1"), pushEvent("ev-1")]);
    expect(state.created).toBe(1);
    expect(state.updated).toBe(1);
  });

  it("salvar durante a sincronização automática não duplica, e dois reenvios viram um só", async () => {
    const { pushEvent, pushPendingEvents } = await import("@/application/sync/calendar-sync");
    await Promise.all([pushPendingEvents("conn-1"), pushPendingEvents("conn-1"), pushEvent("ev-1")]);
    expect(state.created).toBe(1);
    expect(state.updated).toBe(1);
  });
});

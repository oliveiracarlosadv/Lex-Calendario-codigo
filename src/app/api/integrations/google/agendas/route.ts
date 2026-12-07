import { calendarChoices, saveCalendarChoices } from "@/application/sync/calendar-choices";
import { pullConnection } from "@/application/sync/calendar-sync";
import { getSupabaseAdminClient } from "@/infrastructure/supabase/server";
import { fail, getUserContext, json } from "@/lib/api";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Agendas da conta Google, com as que já aparecem no Lex marcadas. */
export async function GET() {
  const ctx = await getUserContext();
  if (!ctx) return fail("Não autenticado", 401);
  try {
    return json(await calendarChoices(ctx.user.id));
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}

/** Grava a escolha e já traz os compromissos das agendas novas. */
export async function POST(request: Request) {
  const ctx = await getUserContext();
  if (!ctx) return fail("Não autenticado", 401);
  const body = (await request.json().catch(() => null)) as { calendars?: { id: string; name: string; color: string | null }[] } | null;
  if (!Array.isArray(body?.calendars)) return fail("Lista de agendas inválida", 400);
  try {
    const added = await saveCalendarChoices(ctx.user.id, body.calendars);
    let received = 0;
    for (const id of added) {
      try {
        const r = await pullConnection(id);
        received += r.created + r.updated;
      } catch (e) {
        await getSupabaseAdminClient().from("calendar_connections").update({ last_error: (e as Error).message.slice(0, 500) }).eq("id", id);
      }
    }
    return json({ added: added.length, received });
  } catch (e) {
    return fail((e as Error).message, 400);
  }
}

"use client";

import { CalendarPlus } from "lucide-react";
import { openCalendarsPicker } from "@/components/settings/google-calendars-picker";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { useCategories, useConnections } from "@/hooks/use-records";
import { isExtraCalendar } from "@/infrastructure/integrations/types";
import { useCalendarStore } from "@/stores/calendar-store";
import { useUiStore } from "@/stores/ui-store";

export function CategoryFilter() {
  const { data: categories } = useCategories();
  const { hiddenCategories, toggleCategory, onlyMine, setOnlyMine } = useCalendarStore();
  const { data: connections = [] } = useConnections();
  const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen);
  const google = connections.some((c) => c.provider === "google" && c.is_active);
  const extras = connections.filter((c) => isExtraCalendar(c));

  return (
    <div className="space-y-2">
      <p className="px-2 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">Agendas</p>
      <div className="space-y-0.5">
        {(categories ?? []).map((c) => (
          <label key={c.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13.5px] hover:bg-accent/60">
            <Checkbox color={c.color} checked={!hiddenCategories.includes(c.id)} onCheckedChange={() => toggleCategory(c.id)} />
            <span className="truncate">{c.name}</span>
          </label>
        ))}
      </div>
      <label className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-[13.5px] hover:bg-accent/60">
        Somente meus compromissos
        <Switch checked={onlyMine} onCheckedChange={setOnlyMine} />
      </label>
      {google && (
        <div className="space-y-0.5 pt-1">
          <p className="px-2 pt-1 text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">Google Agenda</p>
          {extras.map((c) => (
            <div key={c.id} className="flex items-center gap-2.5 px-2 py-1 text-[13.5px]">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.calendar_color ?? "hsl(var(--muted-foreground))" }} />
              <span className="truncate">{c.calendar_name ?? c.external_calendar_id}</span>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false); // no celular, fecha o menu antes de abrir a janela
              openCalendarsPicker();
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13.5px] text-primary hover:bg-accent/60"
          >
            <CalendarPlus className="size-4" /> Outras agendas do Google
          </button>
        </div>
      )}
    </div>
  );
}

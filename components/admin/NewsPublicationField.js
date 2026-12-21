"use client";

import { useState } from "react";
import { newsPublicationFields, newsTimeInBrussels } from "@/lib/newsEditorial";

const INPUT = "rounded border border-line/15 bg-surface2 px-2 py-1.5 text-sm";

export default function NewsPublicationField({ value, onChange }) {
  const [invalidTime, setInvalidTime] = useState("");
  const { day, time } = newsPublicationFields(value);
  function update(date, hour) {
    const next = newsTimeInBrussels(date, hour);
    if (date && hour && !next) { setInvalidTime(hour); return; }
    setInvalidTime("");
    onChange(next);
  }
  return <div className="space-y-1">
    <div className="flex flex-wrap gap-3">
      <label className="grid gap-1 text-xs font-bold text-muted">Date de publication
        <input type="date" className={INPUT} value={day} onChange={(event) => update(event.target.value, time)} />
      </label>
      <label className="grid gap-1 text-xs font-bold text-muted">Heure de Bruxelles
        <input type="time" className={INPUT} value={invalidTime || time} onChange={(event) => update(day, event.target.value)} disabled={!day} />
      </label>
    </div>
    {invalidTime && <p role="alert" className="text-xs text-red-400">Cette heure n’existe pas à cette date en Belgique.</p>}
    {!day && <p className="text-xs text-muted">La date et l’heure sont ajoutées à la publication.</p>}
    <p className="text-xs text-muted">La date est éditoriale : elle ne programme pas automatiquement la mise en ligne.</p>
  </div>;
}

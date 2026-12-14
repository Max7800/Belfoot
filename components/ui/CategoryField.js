"use client";
import { useEffect, useId, useState } from "react";
import { listCategories } from "@/lib/categories";

export default function CategoryField({ scope, value, onChange, inputLabel = "Rubrique", placeholder = "Choisir ou écrire une rubrique" }) {
  const [cats, setCats] = useState([]);
  const listId = useId();
  useEffect(() => { listCategories(scope, { activeOnly: true }).then(setCats).catch(() => {}); }, [scope]);
  const cur = cats.find((c) => c.name === value);
  if (scope === "news") return <div><input aria-label={inputLabel} list={listId} value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="w-full rounded border border-line/10 bg-surface2 px-3 py-2 text-sm" /><datalist id={listId}>{[...new Set([...cats.map((c) => c.name), "Pro League", "Challenger Pro League", "Europe", "Diables Rouges", "Belges à l’étranger", "La relève", "Mercato"])].map((name) => <option key={name} value={name} />)}</datalist></div>;
  return (
    <div className="flex items-center gap-2">
      <select value={value || ""} onChange={(e) => onChange(e.target.value)} className="rounded border border-line/10 bg-surface2 px-3 py-2 text-sm outline-none focus:border-accent">
        <option value="">—</option>
        {cats.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
      </select>
      {cur && <span className="h-4 w-4 rounded-full" style={{ background: cur.color }} />}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { competitionPortalScope, orderPortalCompetitions } from "@/lib/competitionPortalOrder";
import { supabase } from "@/lib/supabaseClient";

const PORTALS = [["national", "Belgique"], ["europe", "Europe"]];
const ARROW_CLASS = "grid size-10 place-items-center rounded-lg border border-line/15 hover:bg-surface2 disabled:opacity-30";

export default function CompetitionPortalOrder({ value, onChange }) {
  const [competitions, setCompetitions] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    supabase.from("competitions")
      .select("id,name,position,public_visible,competition_scope,provider,external_id,ext")
      .then(({ data, error: loadError }) => {
        if (loadError) setError(true);
        else setCompetitions((data || []).filter((competition) => competition.public_visible !== false));
      });
  }, []);

  function move(portal, rows, index, offset) {
    const next = rows.map((row) => row.id);
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    onChange({ ...value, [portal]: next });
  }

  return (
    <section className="mt-6 border-t border-line/15 pt-4">
      <h3 className="font-bold">Ordre des compétitions</h3>
      <p className="mt-1 text-xs text-muted">Utilise les flèches, puis enregistre pour appliquer l’ordre sur la page Compétitions.</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-400">Impossible de charger la liste des compétitions.</p>}
      {!competitions && !error && <p className="mt-3 text-sm text-muted">Chargement des compétitions…</p>}
      {competitions && <div className="mt-3 grid items-start gap-4 sm:grid-cols-2">
        {PORTALS.map(([portal, label]) => {
          const included = competitions.filter((competition) => competitionPortalScope(competition) === portal);
          const rows = orderPortalCompetitions(included, portal, value?.[portal]);
          return <div key={portal} className="rounded-xl border border-line/15 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold">{label}</h4>
              {value?.[portal]?.length > 0 && <button type="button" onClick={() => onChange({ ...value, [portal]: [] })} className="text-xs text-muted underline hover:text-content">Rétablir l’ordre par défaut</button>}
            </div>
            {rows.length === 0 && <p className="text-xs text-muted">Aucune compétition publique.</p>}
            <ol aria-label={label} className="space-y-1">
              {rows.map((row, index) => <li key={row.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-2 py-1">
                <span className="text-sm font-semibold">{row.name}</span>
                <div className="flex shrink-0 gap-1">
                  <button type="button" className={ARROW_CLASS} aria-label={`Monter ${row.name}`} disabled={index === 0} onClick={() => move(portal, rows, index, -1)}>↑</button>
                  <button type="button" className={ARROW_CLASS} aria-label={`Descendre ${row.name}`} disabled={index === rows.length - 1} onClick={() => move(portal, rows, index, 1)}>↓</button>
                </div>
              </li>)}
            </ol>
          </div>;
        })}
      </div>}
    </section>
  );
}

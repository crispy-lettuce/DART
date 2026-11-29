import { useMemo, useState } from 'react';
import { type EditPreview, type Replacement, commitEdit, previewEdit } from '../../data/edit';
import { db } from '../../data';
import {
  type Dart,
  type GameEvent,
  type X01Settings,
  type X01Visit,
  BULLSEYE,
  MISS,
  OUTER_BULL,
  parseDart,
} from '../../engine';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import { MESSAGES } from '../game/errors';
import ui from '../ui.module.css';
import styles from './history.module.css';

type Ring = 'S' | 'D' | 'T';
const NUMBERS = Array.from({ length: 20 }, (_, i) => String(i + 1));

/** A dart as two choices: a target (1–20, outer bull, bull, miss) and, for numbers, a ring. */
function toParts(d: Dart): { ring: Ring; target: string } {
  if (d.multiplier === 0) return { ring: 'S', target: 'M' };
  if (d.segment === 25) return { ring: 'S', target: d.multiplier === 2 ? 'BULL' : '25' };
  return { ring: (['S', 'D', 'T'] as const)[d.multiplier - 1] ?? 'S', target: String(d.segment) };
}

function fromParts(ring: Ring, target: string): Dart {
  if (target === 'M') return MISS;
  if (target === '25') return OUTER_BULL;
  if (target === 'BULL') return BULLSEYE;
  return parseDart(`${ring}${target}`);
}

/**
 * Corrects one visit. A visit entered dart by dart is edited as its darts (the missing
 * darts of a short visit stay as misses); a keypad visit is edited as its total. The
 * result is previewed live, with a warning if the edit changes how the match went.
 */
export function EditVisitSheet({
  gameId,
  visit,
  events,
  who,
  onClose,
}: {
  gameId: string;
  visit: X01Visit;
  events: readonly GameEvent<X01Settings>[];
  who: string;
  onClose: () => void;
}) {
  const byDart = visit.entry === 'darts';
  const [darts, setDarts] = useState<Dart[]>(() => visit.darts.filter((d) => !d.auto).map((d) => d.dart));
  const [total, setTotal] = useState(String(visit.points));
  const [dartsUsed, setDartsUsed] = useState<1 | 2 | 3>(visit.dartsThrown as 1 | 2 | 3);
  const [atDouble, setAtDouble] = useState(visit.attempts);
  const [gameShot, setGameShot] = useState(visit.checkout);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const replacement: Replacement | null = useMemo(() => {
    if (byDart) return darts.length === 0 ? null : { darts };
    const t = Number(total);
    if (total.trim() === '' || !Number.isInteger(t) || t < 0 || t > 180) return null;
    // Darts at a double is always sent (0 is fine when it isn't asked); the preview says if the number doesn't fit.
    const finishing = t === visit.startScore;
    return {
      total: t,
      ...(finishing ? { gameShot, ...(gameShot ? { darts: dartsUsed } : {}) } : {}),
      dartsAtDouble: atDouble,
    };
  }, [byDart, darts, total, dartsUsed, atDouble, gameShot, visit.startScore]);

  const preview: EditPreview | null = useMemo(
    () => (replacement ? previewEdit(events, visit, replacement) : null),
    [events, visit, replacement],
  );

  const needs = preview && !preview.ok ? preview.error : null;
  const askAtDouble =
    needs === 'needsDartsAtDouble' || needs === 'invalidDartsAtDouble' || atDouble > 0 || visit.attempts > 0;
  const changes = preview?.ok === true && preview.changesOutcome;
  const canSave = preview?.ok === true && !saving;

  const save = async () => {
    if (!replacement || !preview?.ok) return;
    setSaving(true);
    setSaveError('');
    const r = await commitEdit(db, gameId, visit, replacement, changes);
    setSaving(false);
    if (r.ok) onClose();
    else setSaveError(MESSAGES[r.error] ?? 'Could not save the change');
  };

  const setDart = (i: number, d: Dart) => setDarts((cur) => cur.map((x, j) => (j === i ? d : x)));

  return (
    <Sheet title={`Edit ${who}'s visit`} onClose={onClose}>
      <p className={ui.muted} style={{ margin: 0 }}>
        Started on {visit.startScore}. {visit.entry === 'darts' ? 'Entered dart by dart.' : 'Entered as a visit total.'}
      </p>

      {byDart ? (
        <div className={styles.editDarts}>
          {darts.map((d, i) => {
            const { ring, target } = toParts(d);
            const isNumber = target !== 'M' && target !== '25' && target !== 'BULL';
            return (
              <div key={i} className={styles.editDart}>
                <span className={styles.editDartNo}>Dart {i + 1}</span>
                <select
                  className={ui.select}
                  aria-label={`Dart ${i + 1} ring`}
                  value={ring}
                  disabled={!isNumber}
                  onChange={(e) => setDart(i, fromParts(e.target.value as Ring, target))}
                >
                  <option value="S">Single</option>
                  <option value="D">Double</option>
                  <option value="T">Treble</option>
                </select>
                <select
                  className={ui.select}
                  aria-label={`Dart ${i + 1} number`}
                  value={target}
                  onChange={(e) => setDart(i, fromParts(ring, e.target.value))}
                >
                  <option value="M">Miss</option>
                  {NUMBERS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                  <option value="25">Outer bull (25)</option>
                  <option value="BULL">Bull (50)</option>
                </select>
                <button
                  type="button"
                  className={ui.iconButton}
                  aria-label={`Remove dart ${i + 1}`}
                  disabled={darts.length === 1}
                  onClick={() => setDarts((cur) => cur.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            );
          })}
          {darts.length < 3 && (
            <button type="button" className={ui.button} onClick={() => setDarts((cur) => [...cur, parseDart('S20')])}>
              + Add a dart
            </button>
          )}
          <p className={ui.muted} style={{ margin: 0 }}>
            Darts not listed count as misses.
          </p>
        </div>
      ) : (
        <div className={styles.editDarts}>
          <label className={styles.editField}>
            <span className={ui.label}>Visit total</span>
            <input
              className={ui.input}
              type="number"
              inputMode="numeric"
              min={0}
              max={180}
              value={total}
              onChange={(e) => setTotal(e.target.value)}
            />
          </label>
          {Number(total) === visit.startScore && (
            <>
              <label className={styles.editCheck}>
                <span>Game shot</span>
                <input type="checkbox" checked={gameShot} onChange={(e) => setGameShot(e.target.checked)} />
              </label>
              {gameShot && (
                <div className={styles.editField}>
                  <span className={ui.label}>Darts used</span>
                  <Segmented<number>
                    label="Darts used"
                    value={dartsUsed}
                    onChange={(v) => setDartsUsed(v as 1 | 2 | 3)}
                    options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
                  />
                </div>
              )}
            </>
          )}
          {askAtDouble && (
            <div className={styles.editField}>
              <span className={ui.label}>Darts at a double</span>
              <Segmented<number>
                label="Darts at a double"
                value={atDouble}
                onChange={setAtDouble}
                options={[0, 1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
              />
            </div>
          )}
        </div>
      )}

      <div role="status" aria-live="polite" className={styles.editPreview}>
        {preview === null && <span className={ui.muted}>Enter at least one dart.</span>}
        {preview && !preview.ok && <span className={ui.error}>{MESSAGES[preview.error] ?? 'Not allowed'}</span>}
        {preview?.ok && !changes && (
          <span className={ui.muted}>Later scores will be recalculated. The result stays the same.</span>
        )}
        {preview?.ok && changes && (
          <span className={ui.error}>
            This changes how the match went (a leg or the match would have a different winner, or later visits no longer
            fit). Everything after this visit will be discarded.
          </span>
        )}
      </div>
      {saveError && (
        <p className={ui.error} role="alert" style={{ margin: 0 }}>
          {saveError}
        </p>
      )}

      <button type="button" className={ui.primary} disabled={!canSave} onClick={() => void save()}>
        {changes ? 'Discard the rest and save' : 'Save change'}
      </button>
      <button type="button" className={ui.button} onClick={onClose}>
        Cancel
      </button>
    </Sheet>
  );
}

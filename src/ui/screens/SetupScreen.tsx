import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { STORAGE_HELP, db, withTimeout } from '../../data';
import { appendInput, createGame, listUnfinished } from '../../data/games';
import { hostMatch, remoteApi } from '../../data/remote';
import { usePlayers, useUnfinished } from '../../data/hooks';
import { getValue, setValue } from '../../data/settings';
import {
  type CricketScoring,
  type CricketSettings,
  type CricketVariant,
  type FinishRule,
  type FormatRule,
  type MatchFormat,
  type Participant,
  type StartRule,
  type X01Settings,
  START_SCORE_MAX,
  START_SCORE_MIN,
  describeFormat,
  winsNeeded,
} from '../../engine';
import { useLook } from '../../app/useTheme';
import { Header } from '../components/Header';
import { Segmented } from '../components/Segmented';
import ui from '../ui.module.css';
import styles from './SetupScreen.module.css';
import { isBotId } from '../../engine';
import {
  Group,
  HelpSheet,
  type HelpCard,
  InProgressSheet,
  PlayerSeats,
  type Seat,
  randomIndex,
  restoreSeats,
} from './setupParts';

const RULE_NAMES: Record<StartRule, string> = { straight: 'Straight in', double: 'Double in', master: 'Master in' };
const RULE_NAMES_OUT: Record<FinishRule, string> = {
  double: 'Double out',
  master: 'Master out',
  straight: 'Straight out',
};

type StartPreset = '301' | '501' | '701' | 'custom';
type StarterMode = 'first' | 'random' | 'bullUp';
type GameKind = 'x01' | 'cricket';

/** What the setup screen remembers between games (R: last-used settings per game). */
interface SavedSetup {
  game: GameKind;
  seats: { id: string; guest: boolean; name: string; team?: number }[];
  /** Played as teams (X01 and Cricket only). */
  teams?: boolean;
  variant: CricketVariant;
  scoring: CricketScoring;
  preset: StartPreset;
  custom: number;
  startRule: StartRule;
  finishRule: FinishRule;
  legs: FormatRule;
  sets: FormatRule | null;
  starter: StarterMode;
}

const DEFAULTS: SavedSetup = {
  game: 'x01',
  seats: [],
  variant: 'cricket',
  scoring: 'standard',
  preset: '501',
  custom: 501,
  startRule: 'straight',
  finishRule: 'double',
  legs: { kind: 'bestOf', n: 3 },
  sets: null,
  starter: 'first',
};

const SAVED_KEY = 'x01.lastSetup';

function step(rule: FormatRule, dir: 1 | -1): FormatRule {
  const by = rule.kind === 'bestOf' ? 2 : 1;
  const n = Math.min(99, Math.max(1, rule.n + dir * by));
  return { ...rule, n };
}

function withKind(rule: FormatRule, kind: FormatRule['kind']): FormatRule {
  if (kind === 'bestOf' && rule.n % 2 === 0) return { kind, n: rule.n + 1 };
  return { kind, n: rule.n };
}

function explain(rule: FormatRule, unit: string): string {
  const need = winsNeeded(rule);
  return rule.kind === 'bestOf'
    ? `Best of ${rule.n}: first to ${need} ${unit}${need === 1 ? '' : 's'} wins. Best of only takes odd numbers.`
    : `First to ${rule.n} ${unit}${rule.n === 1 ? '' : 's'} wins.`;
}

export function SetupScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = params.get('game');
  const players = usePlayers();
  const [loaded, setLoaded] = useState(false);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [teamMode, setTeamMode] = useState(false);
  const [kind, setKind] = useState<GameKind>(DEFAULTS.game);
  const [variant, setVariant] = useState<CricketVariant>(DEFAULTS.variant);
  const [scoring, setScoring] = useState<CricketScoring>(DEFAULTS.scoring);
  const [preset, setPreset] = useState<StartPreset>(DEFAULTS.preset);
  const [custom, setCustom] = useState(DEFAULTS.custom);
  const [startRule, setStartRule] = useState<StartRule>(DEFAULTS.startRule);
  const [finishRule, setFinishRule] = useState<FinishRule>(DEFAULTS.finishRule);
  const [legs, setLegs] = useState<FormatRule>(DEFAULTS.legs);
  const [sets, setSets] = useState<FormatRule | null>(DEFAULTS.sets);
  const [starter, setStarter] = useState<StarterMode>(DEFAULTS.starter);
  const [help, setHelp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const unfinished = useUnfinished();
  const [asking, setAsking] = useState(false);
  // Modernist (stage 4): the rules fold into one summary line that opens to change them.
  const modern = useLook() === 'modernist';
  const [rulesOpen, setRulesOpen] = useState(false);

  // Restore the last setup once the player list has loaded.
  useEffect(() => {
    if (loaded || players === undefined) return;
    void getValue<SavedSetup>(db, SAVED_KEY).then((saved) => {
      const s = { ...DEFAULTS, ...saved };
      setSeats(restoreSeats(s.seats, players));
      setTeamMode(s.teams ?? false);
      setKind(asked === 'x01' || asked === 'cricket' ? asked : s.game);
      setVariant(s.variant);
      setScoring(s.scoring);
      setPreset(s.preset);
      setCustom(s.custom);
      setStartRule(s.startRule);
      setFinishRule(s.finishRule);
      setLegs(s.legs);
      setSets(s.sets);
      setStarter(s.starter);
      setLoaded(true);
    });
  }, [players, loaded, asked]);

  const startScore = preset === 'custom' ? custom : Number(preset);
  const customValid = Number.isInteger(custom) && custom >= START_SCORE_MIN && custom <= START_SCORE_MAX;
  const format: MatchFormat = sets ? { sets, legs } : { legs };
  // Teams: at least two, every one with someone in it, and no DartBot (it can't join a team).
  const teamNumbers = [...new Set(seats.map((x) => x.team ?? 1))].sort((a, b) => a - b);
  const teamProblem = !teamMode
    ? ''
    : seats.some((x) => isBotId(x.id))
      ? "DartBot can't play in a team. Remove it, or play as single players."
      : teamNumbers.length < 2
        ? 'Put the players in at least two teams.'
        : '';
  const canStart =
    seats.length > 0 && teamProblem === '' && (kind !== 'x01' || preset !== 'custom' || customValid) && !busy;

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setProblem('');
    try {
      const member = (s: Seat) => ({
        id: s.id,
        ...(s.preferredDouble === undefined ? {} : { preferredDouble: s.preferredDouble }),
      });
      // In teams, a participant is a team: its members throw in the order they are listed.
      const participants: Participant[] = teamMode
        ? teamNumbers.map((t) => ({
            id: `team-${t}-${crypto.randomUUID().slice(0, 8)}`,
            members: seats.filter((s) => (s.team ?? 1) === t).map(member),
          }))
        : seats.map((s) => ({ id: s.id, members: [member(s)] }));
      const firstStarter = starter === 'first' ? ({ kind: 'chosen', index: 0 } as const) : { kind: starter };
      const names = Object.fromEntries(seats.map((s) => [s.id, s.name]));
      const settings: X01Settings = { startScore, startRule, finishRule, format, firstStarter };
      const cricket: CricketSettings = { variant, scoring, format, firstStarter };
      const game = await withTimeout(
        createGame(
          db,
          kind === 'cricket'
            ? { type: 'cricket', settings: cricket, participants, names }
            : { settings, participants, names },
        ),
        'Saving the new game',
      );
      if (starter === 'random' && participants.length > 1) {
        const pick = participants[randomIndex(participants.length)] as Participant;
        await withTimeout(appendInput(db, game.id, { kind: 'starter', participantId: pick.id }), 'Choosing who starts');
      }
      const saved: SavedSetup = {
        game: kind,
        variant,
        scoring,
        seats: seats.map((s) => ({
          id: s.id,
          guest: s.guest,
          name: s.name,
          ...(s.team === undefined ? {} : { team: s.team }),
        })),
        teams: teamMode,
        preset,
        custom,
        startRule,
        finishRule,
        legs,
        sets,
        starter,
      };
      await withTimeout(setValue(db, SAVED_KEY, saved), 'Remembering the setup');
      void navigate(`/game/${game.id}`);
    } catch (e) {
      setProblem(`${e instanceof Error ? e.message : String(e)} ${STORAGE_HELP}`);
    } finally {
      setBusy(false);
    }
  };

  // Remote play is one player per phone: set up with just yourself, and the other player joins.
  const remoteSeat = seats.length === 1 && !teamMode && seats[0] && !isBotId(seats[0].id) ? seats[0] : null;
  const canInvite = remoteSeat !== null && (kind !== 'x01' || preset !== 'custom' || customValid) && !busy;

  const invite = async () => {
    if (!canInvite || !remoteSeat) return;
    setBusy(true);
    setProblem('');
    try {
      const firstStarter = starter === 'first' ? ({ kind: 'chosen', index: 0 } as const) : { kind: starter };
      const settings: X01Settings | CricketSettings =
        kind === 'cricket'
          ? { variant, scoring, format, firstStarter }
          : { startScore, startRule, finishRule, format, firstStarter };
      const link = await hostMatch(
        db,
        remoteApi,
        { id: remoteSeat.id, name: remoteSeat.name },
        { type: kind, settings },
      );
      void navigate(`/remote/${link.code}`);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  /** Asks first if a match is already in progress. Checks the database at the moment of the tap. */
  const startOrAsk = async () => {
    if (!canStart) return;
    const open = await listUnfinished(db).catch(() => []);
    if (open.length > 0) setAsking(true);
    else await start();
  };

  const first = teamMode ? `Team ${teamNumbers[0] ?? 1}` : (seats[0]?.name ?? 'First player');

  const startFinish = (
    <>
      <Group title="Start" onHelp={() => setHelp('in')}>
        <Segmented<StartRule>
          label="Start rule"
          value={startRule}
          onChange={setStartRule}
          options={[
            { value: 'straight', label: 'Straight in' },
            { value: 'double', label: 'Double in' },
            { value: 'master', label: 'Master in' },
          ]}
        />
      </Group>

      <Group title="Finish" onHelp={() => setHelp('out')}>
        <Segmented<FinishRule>
          label="Finish rule"
          value={finishRule}
          onChange={setFinishRule}
          options={[
            { value: 'double', label: 'Double out' },
            { value: 'master', label: 'Master out' },
            { value: 'straight', label: 'Straight out' },
          ]}
        />
      </Group>
    </>
  );
  const starterGroup = (
    <Group title="First to throw" onHelp={() => setHelp('starter')}>
      <Segmented<StarterMode>
        label="First to throw"
        value={starter}
        onChange={setStarter}
        options={[
          { value: 'first', label: first },
          { value: 'random', label: 'Random' },
          { value: 'bullUp', label: 'Bull-up' },
        ]}
      />
    </Group>
  );
  const starterText =
    starter === 'first'
      ? `${first} throws first`
      : starter === 'random'
        ? 'Random first throw'
        : 'Bull-up for first throw';
  const rulesSummary = [
    ...(kind === 'x01' ? [RULE_NAMES[startRule], RULE_NAMES_OUT[finishRule]] : []),
    starterText,
  ].join(' · ');

  return (
    <>
      <Header title={modern ? 'Play' : 'New match'} />

      <section className={ui.section} aria-label="Game">
        <Segmented<GameKind>
          label="Game"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'x01', label: 'X01' },
            { value: 'cricket', label: 'Cricket' },
          ]}
        />
        {/* Under Modernist these leave the form: Home and the Play hub reach them. */}
        {!modern && (
          <>
            <Link to="/play/practice" className={ui.button}>
              Practice games
            </Link>
            <Link to="/play/killer" className={ui.button}>
              Party games: Killer
            </Link>
          </>
        )}
      </section>

      <PlayerSeats seats={seats} setSeats={setSeats} allowBot teams={{ on: teamMode, set: setTeamMode }} />
      {teamProblem && seats.length > 0 && (
        <p className={ui.error} role="alert" style={{ padding: '0 var(--gutter)' }}>
          {teamProblem}
        </p>
      )}

      {kind === 'x01' ? (
        <>
          <Group title="Start score" onHelp={() => setHelp('start')}>
            <Segmented<StartPreset>
              label="Start score"
              value={preset}
              onChange={setPreset}
              options={[
                { value: '301', label: '301' },
                { value: '501', label: '501' },
                { value: '701', label: '701' },
                { value: 'custom', label: 'Custom' },
              ]}
            />
            {preset === 'custom' && (
              <label className={styles.inline}>
                <span>
                  Custom score ({START_SCORE_MIN}–{START_SCORE_MAX})
                </span>
                <input
                  className={`${ui.input} ${styles.number}`}
                  type="number"
                  inputMode="numeric"
                  min={START_SCORE_MIN}
                  max={START_SCORE_MAX}
                  value={Number.isNaN(custom) ? '' : custom}
                  onChange={(e) => setCustom(e.target.valueAsNumber)}
                  aria-invalid={!customValid}
                />
              </label>
            )}
          </Group>

          {!modern && startFinish}
        </>
      ) : (
        <>
          <Group title="Numbers" onHelp={() => setHelp('variant')}>
            <Segmented<CricketVariant>
              label="Numbers"
              value={variant}
              onChange={setVariant}
              options={[
                { value: 'cricket', label: 'Cricket 15–20' },
                { value: 'tactics', label: 'Tactics 10–20' },
              ]}
            />
          </Group>
          <Group title="Scoring" onHelp={() => setHelp('scoring')}>
            <Segmented<CricketScoring>
              label="Scoring"
              value={scoring}
              onChange={setScoring}
              options={[
                { value: 'standard', label: 'Standard' },
                { value: 'cutthroat', label: 'Cut-throat' },
                { value: 'noscore', label: 'No score' },
              ]}
            />
          </Group>
        </>
      )}

      <Group title="Format" onHelp={() => setHelp('format')}>
        <FormatPicker unit="leg" rule={legs} onChange={setLegs} />
        <label className={styles.inline}>
          <span>Play in sets</span>
          <input
            type="checkbox"
            className={styles.check}
            checked={sets !== null}
            onChange={(e) => setSets(e.target.checked ? { kind: 'bestOf', n: 3 } : null)}
          />
        </label>
        {sets && <FormatPicker unit="set" rule={sets} onChange={setSets} />}
        <p className={ui.muted} style={{ margin: 0 }}>
          {sets ? `${explain(sets, 'set')} Each set: ${explain(legs, 'leg').toLowerCase()}` : explain(legs, 'leg')}
        </p>
      </Group>

      {modern ? (
        <section className={ui.section} aria-labelledby="rules-h">
          <h2 id="rules-h" className={ui.label}>
            Rules
          </h2>
          <div className={styles.summary}>
            <p className={styles.summaryText}>{rulesSummary}</p>
            <button
              type="button"
              className={ui.button}
              aria-expanded={rulesOpen}
              aria-controls="rules-detail"
              onClick={() => setRulesOpen((o) => !o)}
            >
              {rulesOpen ? 'Done' : 'Change'}
            </button>
          </div>
        </section>
      ) : (
        starterGroup
      )}
      {modern && rulesOpen && (
        <div id="rules-detail">
          {kind === 'x01' && startFinish}
          {starterGroup}
        </div>
      )}

      <div className={styles.startBar}>
        {problem && (
          <p className={ui.error} role="alert" style={{ marginBottom: 'var(--space-3)' }}>
            {problem}
          </p>
        )}
        <button
          type="button"
          className={`${ui.primary} ${styles.start}`}
          disabled={!canStart}
          onClick={() => void startOrAsk()}
        >
          {busy ? 'Starting…' : seats.length === 0 ? 'Add a player to start' : `Start · ${describeFormat(format)}`}
        </button>
        {remoteSeat && (
          <button
            type="button"
            className={`${ui.button} ${styles.start}`}
            disabled={!canInvite}
            onClick={() => void invite()}
            style={{ marginTop: 'var(--space-2)' }}
          >
            Invite remote player
          </button>
        )}
      </div>

      {asking && unfinished && unfinished.length > 0 && (
        <InProgressSheet
          unfinished={unfinished}
          onResume={() => void navigate(`/game/${unfinished[0]?.id ?? ''}`)}
          onStartNew={() => {
            setAsking(false);
            void start();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
      {help && HELP[help] && <HelpSheet card={HELP[help]} onClose={() => setHelp(null)} />}
    </>
  );
}

function FormatPicker({ unit, rule, onChange }: { unit: string; rule: FormatRule; onChange: (r: FormatRule) => void }) {
  return (
    <div className={styles.format}>
      <Segmented<FormatRule['kind']>
        label={`${unit}s format`}
        value={rule.kind}
        onChange={(k) => onChange(withKind(rule, k))}
        options={[
          { value: 'bestOf', label: 'Best of' },
          { value: 'firstTo', label: 'First to' },
        ]}
      />
      <div className={styles.stepper}>
        <span className={styles.stepLabel}>{unit === 'leg' ? 'Legs' : 'Sets'}</span>
        <button
          type="button"
          className={ui.button}
          aria-label={`Fewer ${unit}s`}
          disabled={rule.n <= 1}
          onClick={() => onChange(step(rule, -1))}
        >
          −
        </button>
        <span className={`${styles.stepValue} ${ui.num}`} aria-live="polite">
          {rule.n}
        </span>
        <button
          type="button"
          className={ui.button}
          aria-label={`More ${unit}s`}
          disabled={rule.n >= 98}
          onClick={() => onChange(step(rule, 1))}
        >
          +
        </button>
      </div>
    </div>
  );
}

const HELP: Record<string, HelpCard> = {
  start: {
    title: 'Start score',
    text: ['Everyone counts down from this score. The first to reach exactly zero wins the leg.'],
  },
  in: {
    title: 'Start rule',
    text: [
      'Straight in: every dart counts from the start.',
      'Double in: nothing counts until you hit a double (the bull counts as a double). That dart and the rest of the visit count.',
      'Master in: as Double in, but a treble also opens.',
    ],
  },
  out: {
    title: 'Finish rule',
    text: [
      'Double out: the last dart must be a double or the bull. Going below zero, or leaving 1, is a bust.',
      'Master out: a treble can also finish.',
      'Straight out: any dart can finish; leaving 1 is fine.',
      'A bust scores nothing and the score goes back to where the visit started.',
    ],
  },
  format: {
    title: 'Format',
    text: [
      'Best of N (odd): first to win more than half. Best of 5 means first to 3.',
      'First to N: first to win N.',
      'With sets, each set is played as legs, and sets decide the match.',
      'The player who starts changes every leg, right through the match.',
    ],
  },
  variant: {
    title: 'Numbers',
    text: [
      'Cricket uses 15 to 20 and the bull. Tactics uses 10 to 20 and the bull.',
      'Three marks close a number: a single is one mark, a double two, a treble three. The outer bull is one mark, the bull two.',
      'Close every number to win, as long as you are not behind on points.',
    ],
  },
  scoring: {
    title: 'Scoring',
    text: [
      'Standard: once you have closed a number, more hits on it score its value for you, while anyone still has it open. Most points wins, once you have closed everything.',
      'Cut-throat: those hits add points to every opponent who still has the number open instead. Fewest points wins.',
      'No score: no points at all. The first to close every number wins.',
      'A number everyone has closed is out of play.',
    ],
  },
  starter: {
    title: 'First to throw',
    text: [
      'Pick the first player in the list, let the app choose at random, or throw for the bull and tell the app who won.',
    ],
  },
};

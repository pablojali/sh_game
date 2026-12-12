import type { EventLogEntry } from '../types/event.types.ts';
import type {
  CommAction,
  CommRecord,
  CommUnderstood,
  CommReply,
  CommsScript,
  DayWindow,
  CommsState,
  CommTopic,
  PendingAnswer,
  SimulationContent,
  SimulationState,
  TransmitRecord,
} from '../types/simulation.types.ts';
import type { SpeakerId } from '../types/story.types.ts';
import { appendLog, type LogDraft } from './log.ts';
import { inLockdown } from './lockdown.ts';
import { clamp01 } from './math.ts';
import {
  dateLabel,
  pickText,
  radioWorks,
  rescueSweeps,
  supplyDrops,
  sweepOnDay,
} from './RadioEngine.ts';
import {
  airConditions,
  audible,
  commsConfig,
  heardText,
  interferenceConfig,
  receive,
  understanding,
  understood,
} from './interference.ts';
import { hashRandom } from './RandomGenerator.ts';
import { RADIO_KIND_KEYS } from './radioKind.ts';
import { say, tell } from './text.ts';
import type { TimeInfo } from './TimeEngine.ts';

/**
 * Talking back on the radio: the survivor can call for help, give the shelter's position, ask
 * after other survivors, scan the frequencies and answer what comes in. Every message is one of a
 * fixed set (no free text).
 *
 * Whether a call is heard and answered is not a coin toss: it follows the state of the game.
 * - The signal: the radio's condition, and whether the shelter has power (stored, sun or
 *   generator). On the hand crank alone the range is shorter. Transmitting uses no resources.
 * - Who listens: during the lockdown the rescue command hears calls but can send no one; the
 *   first days the channels are jammed; when a rescue sweep is coming or under way, teams are
 *   on the air and answer far more often.
 * - What is sent: each action has its own odds (config.radio.comms).
 * The roll for a message is a hash of the seed and the message's id (tick and action), so
 * reloading a save never changes what came of a call; each action can only be sent once per
 * `cooldownHours`.
 *
 * What it does: distress calls the rescue command heard raise the chance of being found on a trip
 * outside; a confirmed position does more, and during a sweep a team may come to the hatch (the
 * game ends rescued). Questions can reveal the next supply drop or rescue sweep, groups of
 * survivors can relay a call or leave a medical kit at the hatch. Answers come back a few hours
 * later, as radio messages in the log (never at the evening broadcast hour, which keeps its own
 * schedule).
 */

export { COMMS_DEFAULTS, commsConfig } from './interference.ts';

const RECORDS_KEPT = 40;

/** The game's transmissions so far (an empty record for saves from before transmitting). */
export function commsOf(state: SimulationState): CommsState {
  return (
    state.radio.comms ?? {
      records: [],
      pending: [],
      sosHeard: 0,
      located: false,
      groups: [],
      contacted: [],
      gifts: [],
      repliedTo: [],
    }
  );
}

const EMPTY_SCRIPT: CommsScript = { answers: {}, groups: [], relaySweep: [], relayRepeat: [] };
const scriptOf = (content: SimulationContent): CommsScript => content.radio.comms ?? EMPTY_SCRIPT;

// ---------------------------------------------------------------------------------------------
// The conditions
// ---------------------------------------------------------------------------------------------

export type SignalLevel = 'strong' | 'fair' | 'weak' | 'none';

/** How far a call carries: 0 (silent) to 1, from the radio's condition and the power. */
export function signalStrength(
  state: SimulationState,
  content: SimulationContent,
): { value: number; level: SignalLevel; powered: boolean } {
  const { value, powered } = airConditions(state, content);
  const level = value <= 0 ? 'none' : value >= 0.8 ? 'strong' : value >= 0.5 ? 'fair' : 'weak';
  return { value, level, powered };
}

export type ListeningPhase = 'lockdown' | 'crowded' | 'open' | 'sweepSoon' | 'sweepNow';

/** Who is on the air to hear a call right now: a share (0–1) and why. */
export function listening(
  state: SimulationState,
  content: SimulationContent,
): { value: number; phase: ListeningPhase } {
  const cfg = commsConfig(content);
  const day = Math.floor(state.tick / 24);
  const noticeDays = content.config.radio.sweeps.noticeDays;
  const crowded = day < cfg.crowded.days;
  let phase: ListeningPhase;
  let value: number;
  if (inLockdown(state.tick, content)) {
    phase = crowded ? 'crowded' : 'lockdown';
    value = cfg.listening.lockdown;
  } else if (sweepOnDay(state.seed, day, content)) {
    phase = 'sweepNow';
    value = cfg.listening.sweepNow;
  } else if (
    rescueSweeps(state.seed, content).some((w) => w.fromDay > day && w.fromDay - day <= noticeDays)
  ) {
    phase = 'sweepSoon';
    value = cfg.listening.sweepSoon;
  } else {
    phase = crowded ? 'crowded' : 'open';
    value = cfg.listening.open;
  }
  return { value: crowded ? value * cfg.crowded.factor : value, phase };
}

// ---------------------------------------------------------------------------------------------
// What can be sent
// ---------------------------------------------------------------------------------------------

/** Why the radio cannot send now (`action`: why that action cannot be sent), or null. */
export function transmitBlocker(
  state: SimulationState,
  content: SimulationContent,
  action?: CommAction,
): string | null {
  if (state.status !== 'running') return say('log.commsBlockedOver');
  if (!state.shelter.equipment.radio.installed) return say('log.commsBlockedNoRadio');
  if (!radioWorks(state)) return say('log.commsBlockedBroken');
  if (state.expedition) return say('log.commsBlockedAway');
  if (!action) return null;
  const comms = commsOf(state);
  if (action === 'location' && comms.located) return say('log.commsBlockedLocated');
  const wait = cooldownLeft(state, content, action);
  if (wait > 0) return say('log.commsBlockedWait', { hours: wait });
  return null;
}

/** Hours before `action` can be sent again (0: now). */
export function cooldownLeft(
  state: SimulationState,
  content: SimulationContent,
  action: CommAction,
): number {
  const cfg = commsConfig(content);
  const last = [...commsOf(state).records].reverse().find((r) => r.action === action);
  if (!last) return 0;
  const hours = action === 'scan' ? cfg.scanCooldownHours : cfg.cooldownHours;
  return Math.max(0, last.tick + hours - state.tick);
}

/** The replies that make sense for an incoming message (none: it cannot be answered). */
export function repliesFor(entry: EventLogEntry): CommReply[] {
  if (entry.category !== 'radio') return [];
  if (entry.radio === 'scan' && entry.radioGroup)
    return ['alive', 'safe', 'medical', 'survivors', 'moving'];
  switch (entry.radio) {
    case 'sweep':
    case 'sweepToday':
      return ['alive', 'safe', 'medical'];
    case 'drop':
      return ['medical', 'moving'];
    case 'lockdown':
      return ['alive', 'moving'];
    default:
      return [];
  }
}

/**
 * The latest incoming message that can still be answered (heard less than `replyWindowHours`
 * ago, not answered yet) and the replies offered; null if there is none.
 */
export function replyable(
  state: SimulationState,
  content: SimulationContent,
): { entry: EventLogEntry; replies: CommReply[] } | null {
  const cfg = commsConfig(content);
  const answered = new Set(commsOf(state).repliedTo);
  for (let i = state.events.length - 1; i >= 0; i--) {
    const e = state.events[i];
    if (!e || e.tick < state.tick - cfg.replyWindowHours) break;
    const replies = audible(e.reception) ? repliesFor(e) : [];
    if (replies.length > 0) return answered.has(e.seq) ? null : { entry: e, replies };
  }
  return null;
}

/** What the player sends: an action, or a reply to an incoming message (its sequence number). */
export type TransmitRequest = TransmitRecord;

/** The predefined words of a message (the key of its text). */
export function messageKey(req: Pick<TransmitRequest, 'action' | 'reply'>): string {
  return req.action === 'reply' ? REPLY_KEYS[req.reply ?? 'alive'] : ACTION_KEYS[req.action];
}

/** The words of each predefined message: stable keys in src/data/i18n. */
export const ACTION_KEYS: Record<CommAction, string> = {
  sos: 'log.commsSaySos',
  location: 'log.commsSayLocation',
  survivors: 'log.commsSaySurvivors',
  scan: 'log.commsSayScan',
};

export const REPLY_KEYS: Record<CommReply, string> = {
  alive: 'log.commsReplyAlive',
  safe: 'log.commsReplySafe',
  medical: 'log.commsReplyMedical',
  survivors: 'log.commsReplySurvivors',
  moving: 'log.commsReplyMoving',
};

// ---------------------------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------------------------

const roll = (state: SimulationState, id: string, what: string) =>
  hashRandom(state.seed, 'comms', id, what);

function outgoing(req: TransmitRequest, result: string): LogDraft {
  return {
    eventId: 'radio-out',
    title: say('log.radioTitle', { what: say(RADIO_KIND_KEYS.outgoing) }),
    radio: 'outgoing',
    message: `${say(messageKey(req))} ${result}`,
    severity: 'info',
    category: 'radio',
    origin: 'player',
  };
}

/** The next supply drop the survivor does not know of yet (soon enough to matter), if any. */
function unknownDrop(state: SimulationState, content: SimulationContent) {
  const day = Math.floor(state.tick / 24);
  return supplyDrops(state.seed, content).find(
    (w) =>
      w.toDay >= day &&
      w.fromDay - day <= 6 &&
      !state.radio.knownDrops.some((k) => k.fromDay === w.fromDay),
  );
}

/**
 * Sends a message. Returns the new state (the same state if it cannot be sent now: see
 * `transmitBlocker`). The message goes in the log at once, with what came of it; an answer comes
 * later (see `stepComms`).
 */
export function transmit(
  state: SimulationState,
  content: SimulationContent,
  req: TransmitRequest,
): SimulationState {
  const isReply = req.action === 'reply';
  if (transmitBlocker(state, content, isReply ? undefined : (req.action as CommAction)))
    return state;
  const target = isReply ? replyable(state, content) : null;
  if (isReply && (!target || target.entry.seq !== req.replyTo || !req.reply)) return state;
  if (isReply && target && req.reply && !target.replies.includes(req.reply)) return state;

  const draft = structuredClone(state);
  const cfg = commsConfig(content);
  const comms = commsOf(draft);
  draft.radio.comms = comms;
  const id = `${String(draft.tick)}-${req.action}${req.reply ? `-${req.reply}` : ''}`;
  const record: CommRecord = { id, tick: draft.tick, action: req.action, result: 'lost' };
  if (req.reply) record.reply = req.reply;
  if (req.replyTo !== undefined) {
    record.replyTo = req.replyTo;
    comms.repliedTo = [...comms.repliedTo, req.replyTo].slice(-RECORDS_KEPT);
  }
  const signal = signalStrength(draft, content).value;
  const logs: LogDraft[] = [];

  if (req.action === 'scan') {
    logs.push(...scan(draft, content, id, signal, record));
  } else {
    const group = target?.entry.radioGroup;
    if (group) record.group = group;
    const listen = group ? 1 : listening(draft, content).value;
    const chance =
      cfg.chances[isReply ? 'reply' : (req.action as 'sos' | 'location' | 'survivors')];
    let answer = chance.answer * listen;
    if (req.action === 'sos' && comms.sosHeard >= cfg.maxSos) answer *= 0.5;
    const detected = roll(draft, id, 'detect') < clamp01(chance.detect * signal * listen);
    // Picked up is not understood: through the static they may catch all of it, part of it, or
    // nothing. Only what they understood counts (no rescue from a garbled mayday).
    const got: CommUnderstood | null = detected ? understanding(draft, content, id) : null;
    if (got) record.understood = got;
    const answered = got !== null && got !== 'none' && roll(draft, id, 'answer') < clamp01(answer);
    // Understood: the rescue command (or the group, who relays it) knows someone is down here.
    const distress =
      req.action === 'sos' || req.action === 'location' || (isReply && req.reply === 'alive');
    if (got === 'full' && distress && !(req.action === 'location' && answered) && !group)
      comms.sosHeard = Math.min(cfg.maxSos, comms.sosHeard + 1);
    if (answered) {
      record.result = 'awaiting';
      const [lo, hi] = cfg.answerDelayHours;
      const delay = lo + Math.floor(roll(draft, id, 'delay') * (hi - lo + 1));
      const pending: PendingAnswer = {
        recordId: id,
        dueTick: draft.tick + delay,
        topic: got === 'full' ? topicFor(draft, content, req, group, id) : partialTopic(req),
      };
      if (group) pending.group = group;
      comms.pending = [...comms.pending, pending];
    } else
      record.result = !got
        ? 'lost'
        : got === 'none'
          ? 'garbled'
          : got === 'partial'
            ? 'partial'
            : 'detected';
    const words: Record<string, string> = {
      lost: 'log.commsResultLost',
      garbled: 'log.commsResultGarbled',
      partial: 'log.commsResultPartial',
      detected: 'log.commsResultDetected',
      awaiting: got === 'partial' ? 'log.commsResultPartial' : 'log.commsResultAwaiting',
    };
    logs.push(outgoing(req, say(words[record.result] ?? 'log.commsResultLost')));
  }

  comms.records = [...comms.records, record].slice(-RECORDS_KEPT);
  appendLog(draft, logs, content.config.events.logLimit);
  // In the decision history, so `replay` sends it again at the same hour.
  const previous = draft.decisionHistory.find((r) => r.tick === draft.tick);
  const sent: TransmitRecord = { action: req.action };
  if (req.reply) sent.reply = req.reply;
  if (req.replyTo !== undefined) sent.replyTo = req.replyTo;
  draft.decisionHistory = [
    ...draft.decisionHistory.filter((r) => r.tick !== draft.tick),
    {
      ...previous,
      tick: draft.tick,
      decisions: previous?.decisions ?? { ...draft.decisions },
      transmit: [...(previous?.transmit ?? []), sent],
    },
  ];
  return draft;
}

function topicFor(
  state: SimulationState,
  content: SimulationContent,
  req: TransmitRequest,
  group: string | undefined,
  id: string,
): CommTopic {
  const cfg = commsConfig(content);
  if (group) {
    const reply = req.reply ?? 'safe';
    if (reply === 'medical' && commsOf(state).gifts.includes(group)) return 'groupSafe';
    const byReply: Record<CommReply, CommTopic> = {
      alive: 'groupAlive',
      safe: 'groupSafe',
      medical: 'groupMedical',
      survivors: 'groupSurvivors',
      moving: 'groupMoving',
    };
    return byReply[reply];
  }
  if (req.action === 'reply') return req.reply ?? 'safe';
  if (req.action === 'sos') return inLockdown(state.tick, content) ? 'sosLockdown' : 'sos';
  if (req.action === 'location') return 'location';
  return unknownDrop(state, content) && roll(state, id, 'drop-tip') < cfg.dropTip
    ? 'survivorsDrop'
    : 'survivors';
}

/** The answer to a call understood only in part: they ask for it again (no information got through). */
function partialTopic(req: TransmitRequest): CommTopic {
  if (req.action === 'sos') return 'sosPartial';
  if (req.action === 'location') return 'locationPartial';
  return 'sayAgain';
}

/** Turning the dial: a group of survivors, the emergency relay, or only static. */
function scan(
  draft: SimulationState,
  content: SimulationContent,
  id: string,
  signal: number,
  record: CommRecord,
): LogDraft[] {
  const cfg = commsConfig(content);
  const script = scriptOf(content);
  const comms = commsOf(draft);
  const r = roll(draft, id, 'scan');
  const unheard = script.groups.filter((g) => !comms.groups.includes(g.id));
  const groupOdds = unheard.length > 0 ? cfg.scan.group * signal : 0;
  const relayOdds = cfg.scan.relay * signal;
  // Something is out there: how much of it comes through the static (lost: missed it).
  const rx = r < groupOdds + relayOdds ? receive(draft, content, 'scan', id) : 'lost';
  if (rx === 'unintelligible') {
    record.result = 'garbled';
    return [outgoing({ action: 'scan' }, say('log.commsResultScanGarbled'))];
  }
  const found = (entry: LogDraft): LogDraft[] => {
    record.result = 'found';
    if (rx !== 'clear') entry.reception = rx;
    return [outgoing({ action: 'scan' }, say('log.commsResultFound')), entry];
  };
  const heard = (template: string, fills: Record<string, string> = {}) =>
    heardText(rx, template, fills, draft.seed, 'scan', id);
  if (rx !== 'lost' && r < groupOdds) {
    const group = unheard[Math.floor(roll(draft, id, 'which') * unheard.length)] ?? unheard[0];
    if (group) {
      comms.groups = [...comms.groups, group.id];
      return found({
        eventId: 'radio-scan',
        title: say('log.radioTitle', { what: say(RADIO_KIND_KEYS.scan) }),
        radio: 'scan',
        radioGroup: group.id,
        message: heard(group.text),
        severity: 'info',
        category: 'radio',
        origin: 'player',
      });
    }
  }
  if (rx !== 'lost' && r < groupOdds + relayOdds) {
    // The automatic emergency relay repeats the schedule: the next sweep, if one is coming. The
    // dates are only learned if they come through (the relay can be found again).
    const day = Math.floor(draft.tick / 24);
    const next = rescueSweeps(draft.seed, content).find((w) => w.toDay >= day);
    const open = next && !inLockdown(draft.tick, content);
    const known = next && draft.radio.knownSweeps.some((w) => w.fromDay === next.fromDay);
    if (open && next && !known && understood(rx))
      draft.radio.knownSweeps = [...draft.radio.knownSweeps, next];
    const text =
      open && next
        ? heard(pickText(script.relaySweep, draft.seed, 'relay', id), {
            from: dateLabel(next.fromDay, content),
            to: dateLabel(next.toDay, content),
          })
        : heard(pickText(script.relayRepeat, draft.seed, 'relay-repeat', id));
    if (text)
      return found({
        eventId: 'radio-scan',
        title: say('log.radioTitle', { what: say(RADIO_KIND_KEYS.scan) }),
        radio: 'scan',
        message: text,
        severity: 'info',
        category: 'radio',
        origin: 'player',
      });
  }
  record.result = 'nothing';
  return [outgoing({ action: 'scan' }, say('log.commsResultNothing'))];
}

// ---------------------------------------------------------------------------------------------
// Answers and what they bring
// ---------------------------------------------------------------------------------------------

const RESCUE_TOPICS = new Set<CommTopic>([
  'sos',
  'sosLockdown',
  'location',
  'alive',
  'safe',
  'medical',
  'moving',
  'survivors',
  'survivorsDrop',
]);

/**
 * The words of an answer, before interference: a template and the facts it carries (`{place}` of
 * a supply drop, `{group}`), and the drop it reveals, if any.
 */
function answerWords(
  draft: SimulationState,
  content: SimulationContent,
  p: PendingAnswer,
): { template: string; fills: Record<string, string>; drop: DayWindow | null } {
  const script = scriptOf(content);
  const pick = (topic: CommTopic) =>
    pickText(script.answers[topic] ?? [], draft.seed, 'answer', p.recordId) ||
    say('log.commsAnswerGeneric');
  const group = script.groups.find((g) => g.id === p.group);
  const fills: Record<string, string> = { group: group?.name ?? '' };
  if (p.topic === 'survivorsDrop') {
    const drop = unknownDrop(draft, content);
    if (drop) {
      fills.place = pickText(content.radio.places, draft.seed, 'drop-place', drop.fromDay);
      return { template: pick('survivorsDrop'), fills, drop };
    }
    return { template: pick('survivors'), fills, drop: null };
  }
  return { template: pick(p.topic), fills, drop: null };
}

/**
 * Every hour: answers that are due come on the air (if the survivor is home and the radio works,
 * and never at the broadcast hour), and during a sweep, with the position known, a team may come
 * to the hatch. Runs after the evening broadcast. Mutates the draft.
 *
 * An answer comes through the static like any message. Lost entirely, it is sent again a little
 * later (a few times). What the other side does about a call (the position, a kit at the hatch)
 * rests on what *they* understood; what the survivor learns from the answer (a drop's place) only
 * counts if it was heard.
 */
export function stepComms(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
): LogDraft[] {
  const comms = draft.radio.comms;
  if (!comms) return [];
  const cfg = commsConfig(content);
  const ic = interferenceConfig(content);
  const logs: LogDraft[] = [];
  const canHear =
    !draft.expedition && radioWorks(draft) && time.hourOfDay !== content.config.radio.broadcastHour;
  if (canHear && comms.pending.length > 0) {
    const due = comms.pending.filter((p) => p.dueTick <= draft.tick);
    comms.pending = comms.pending.filter((p) => p.dueTick > draft.tick);
    for (const p of due) {
      const tries = p.retries ?? 0;
      let rx = receive(draft, content, 'answer', p.recordId, tries);
      if (rx === 'lost' && tries < ic.answerRetries) {
        comms.pending = [
          ...comms.pending,
          { ...p, dueTick: draft.tick + ic.retryHours, retries: tries + 1 },
        ];
        continue;
      }
      if (rx === 'lost') rx = 'unintelligible';
      const words = answerWords(draft, content, p);
      if (words.drop && understood(rx))
        draft.radio.knownDrops = [...draft.radio.knownDrops, words.drop];
      const message = heardText(rx, words.template, words.fills, draft.seed, 'answer', p.recordId);
      const speaker: SpeakerId | undefined =
        RESCUE_TOPICS.has(p.topic) && audible(rx) ? content.radio.voices.rescue : undefined;
      if (p.topic === 'location') comms.located = true;
      if (p.group && !comms.contacted.includes(p.group))
        comms.contacted = [...comms.contacted, p.group];
      if (p.topic === 'groupAlive') comms.sosHeard = Math.min(cfg.maxSos, comms.sosHeard + 1);
      if (p.topic === 'groupMedical' && p.group && !comms.gifts.includes(p.group)) {
        comms.gifts = [...comms.gifts, p.group];
        draft.resources.medicalUnits += 1;
      }
      const record = comms.records.find((r) => r.id === p.recordId);
      if (record) {
        record.result = 'answered';
        record.answerSeq = draft.nextEventSeq + logs.length;
      }
      const entry: LogDraft = {
        eventId: 'radio-answer',
        title: say('log.radioTitle', { what: say(RADIO_KIND_KEYS.answer) }),
        radio: 'answer',
        message,
        severity: audible(rx) ? 'warning' : 'info',
        category: 'radio',
        origin: 'consequence',
      };
      if (speaker) entry.speaker = speaker;
      if (rx !== 'clear') entry.reception = rx;
      logs.push(entry);
    }
  }
  logs.push(...maybeHatchRescue(draft, content, time));
  return logs;
}

/** The chance today that a team comes to the hatch (0 unless a sweep is on and they know where). */
export function hatchRescueChance(state: SimulationState, content: SimulationContent): number {
  const comms = state.radio.comms;
  if (!comms?.located || inLockdown(state.tick, content)) return 0;
  if (!sweepOnDay(state.seed, Math.floor(state.tick / 24), content)) return 0;
  const h = commsConfig(content).hatchRescue;
  return Math.min(h.max, h.chance + h.perSos * comms.sosHeard);
}

function maybeHatchRescue(
  draft: SimulationState,
  content: SimulationContent,
  time: TimeInfo,
): LogDraft[] {
  const h = commsConfig(content).hatchRescue;
  if (time.hourOfDay !== h.hour || draft.expedition || draft.status !== 'running') return [];
  const chance = hatchRescueChance(draft, content);
  if (chance <= 0 || hashRandom(draft.seed, 'hatch-rescue', time.dayIndex) >= chance) return [];
  draft.status = 'rescued';
  return [
    {
      eventId: 'radio-rescue',
      title: tell(content.story, 'log', 'radioRescueTitle'),
      message: tell(content.story, 'log', 'radioRescue'),
      severity: 'info',
      category: 'milestone',
      origin: 'consequence',
      speaker: content.radio.voices.rescue,
    },
  ];
}

/** Rescue weight a trip outside gains from the calls the rescue command heard. */
export function commsRescueWeight(state: SimulationState, content: SimulationContent): number {
  const comms = state.radio.comms;
  if (!comms) return 0;
  const cfg = commsConfig(content);
  return (
    cfg.rescueWeightPerSos * Math.min(comms.sosHeard, cfg.maxSos) +
    (comms.located ? cfg.locatedRescueWeight : 0)
  );
}

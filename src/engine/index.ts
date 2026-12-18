/** Public API of the simulation engine. The UI should import from here only. */
export * from './SimulationEngine.ts';
export * from './PreparationEngine.ts';
export * from './SaveSerializer.ts';
export * from './selectors.ts';
export { EQUIPMENT_IDS } from './equipment.ts';
export { dropOnDay, radioWorks, rescueSweeps, supplyDrops, sweepOnDay } from './RadioEngine.ts';
export {
  HOURS_PER_DAY,
  INITIAL_PLAYBACK,
  ticksForElapsed,
  type PlaybackSpeed,
  type PlaybackState,
} from './TimeEngine.ts';
export { inLockdown, lockdownDays } from './lockdown.ts';
export { radioHeadline, radioKind } from './radioKind.ts';
export {
  ACTION_KEYS,
  commsOf,
  cooldownLeft,
  hatchRescueChance,
  listening,
  messageKey,
  replyable,
  REPLY_KEYS,
  repliesFor,
  signalStrength,
  transmit,
  transmitBlocker,
  type ListeningPhase,
  type SignalLevel,
  type TransmitRequest,
} from './RadioComms.ts';
export {
  airConditions,
  audible,
  understood,
  type AirConditions,
  type SignalQuality,
} from './interference.ts';
export { setEngineText, sourceText } from './text.ts';
export { crankBlocker, lanternCharge, lanternLit, lanternOn, salvageOf } from './salvage.ts';
export { medicalBlocker } from './HumanEngine.ts';
export {
  defaultPlan,
  lateDeparture,
  packWeight,
  tripHours,
  tripSupplies,
} from './ExpeditionEngine.ts';
export {
  SECTOR_IDS,
  knownDropIn,
  recentVisits,
  searchHours,
  searchedSpots,
  sectorConfig,
  sectorRichness,
  sectors,
  unstable,
} from './sectors.ts';
export {
  JOURNAL_DAYS,
  REFLECTION_MAX,
  journalDateLabel,
  SUPPLIES_PAGE_ID,
  journalEntries,
  journalOf,
  abandonJournal,
  writeReflection,
} from './journal.ts';
export { shakesShelter } from './DisasterRegistry.ts';

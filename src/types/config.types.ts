import type { ActivityLevel, SleepPriority } from './human.types.ts';
import type { DailyDecisions, HeatingLevel, VentilationLevel } from './simulation.types.ts';

export type ExpeditionOutcome =
  'cache' | 'supplies' | 'scraps' | 'nothing' | 'injured' | 'rescued' | 'killed';

/** What a trip is for: food, water and useful things, or getting found by the rescue teams. */
export type ExpeditionObjective = 'supplies' | 'signals';

/** The parts of the area around the shelter a trip can head for (the exploration map). */
export type SectorId = 'residential' | 'commercial' | 'industrial' | 'medical';

/**
 * A sector of the map: how far it is, what it tends to hold and how dangerous it is. All of it
 * shifts odds; nothing is guaranteed.
 */
export interface SectorConfig {
  /** Hours of the trip spent getting there and back: less time to search. */
  travelHours: number;
  /** Outcome weights are multiplied by these (risks, finds, rescue teams met). */
  outcomes: Record<ExpeditionOutcome, number>;
  /** Share of food (the rest drinking water) in what a chosen trip brings back. */
  foodShare: number;
  /** The chance of finding equipment is multiplied by this… */
  salvageChance: number;
  /** …and the weight of these items (by id) among the finds. */
  items: Record<string, number>;
  /** After an aftershock: injury and death this many times as likely, for `unstableDays`. */
  aftershockDanger: number;
}

/** How sectors change: picked over by visits (recovering slowly), shaken by aftershocks. */
export interface SectorRules {
  /** Finds fall by this share per recent visit to the same sector… */
  depletionPerVisit: number;
  /** …visits older than this many days no longer count. */
  recoverDays: number;
  /** Days a sector stays unstable after an aftershock. */
  unstableDays: number;
  /** A supply drop outside its sector still helps a little: this share of its effect. */
  dropElsewhere: number;
  /** Search time never falls below this many hours, however far the sector. */
  minSearchHours: number;
}

export interface ExpeditionObjectiveConfig {
  /** Outcome weights are multiplied by these. */
  outcomes: Record<ExpeditionOutcome, number>;
  /** The chance of finding equipment is multiplied by this. */
  salvageChance: number;
  /** The weight of radios among the finds is multiplied by this. */
  radioWeight: number;
  /** Chance per hour outside to come across signs of the rescue teams (an upcoming sweep). */
  evidencePerHour: number;
}

interface Range {
  min: number;
  max: number;
}

/** Something a trip outside can bring back. Effects are applied once, when it arrives. */
export interface SalvageItem {
  id: string;
  /** Lower-case, as it reads in a sentence ("a crank lantern"). */
  name: string;
  kg: number;
  /** Relative chance among the items that would be useful right now. */
  weight: number;
  medicalUnits?: number;
  /** Peak watts added to the shelter's solar supply. */
  solarW?: number;
  /** Watt-hours added to battery capacity. */
  batteryWh?: number;
  fuelL?: number;
  /** Condition points restored to the most worn piece of equipment. */
  repair?: number;
  /** Light that needs no power: repairs keep their pace during outages. */
  lantern?: boolean;
  /** Installs a working radio, or replaces a broken one. */
  radio?: boolean;
}

/** Odds of a transmission being picked up and answered. */
export interface CommsChance {
  detect: number;
  answer: number;
}

/** How transmitting works: who listens, when, and what it does. */
export interface CommsConfig {
  /** Hours before the same action can be sent again (scans have their own). */
  cooldownHours: number;
  scanCooldownHours: number;
  /** How long after it comes an incoming message can still be answered. */
  replyWindowHours: number;
  /** Hours an answer takes to come back. */
  answerDelayHours: [number, number];
  chances: Record<'sos' | 'location' | 'survivors' | 'reply', CommsChance>;
  /** Range on the hand crank alone (no stored power, no sun, no generator), as a share of full. */
  unpoweredRange: number;
  /** Who is listening: share of calls heard and answered in each phase of the scenario. */
  listening: {
    lockdown: number;
    open: number;
    sweepSoon: number;
    sweepNow: number;
  };
  /** The first days the channels are jammed with calls: listening is multiplied by `factor`. */
  crowded: { days: number; factor: number };
  /** Distress calls heard count up to this. */
  maxSos: number;
  /** Rescue weight on trips outside per distress call heard, and once the position is known. */
  rescueWeightPerSos: number;
  locatedRescueWeight: number;
  /** A sweep with the position known: chance each day the team comes to the hatch. */
  hatchRescue: { hour: number; chance: number; perSos: number; max: number };
  /** Scanning: chance of finding a group, or the relay, scaled by the signal. */
  scan: { group: number; relay: number };
  /** Chance a survivors' question also learns of the next supply drop (if one is coming). */
  dropTip: number;
  /** Static, weak signals and messages that only partly come through (older configs: defaults). */
  interference?: InterferenceConfig;
}

/** Entry in the disaster selection list (data/scenarios/index.json). */
export interface ScenarioSummary {
  id: string;
  name: string;
  tagline: string;
  /** Days to survive underground; longer disasters are harder. */
  durationDays: number;
  /** 1 (easiest) to 5 (hardest). */
  difficulty: number;
  /** Credits to prepare the shelter; grows with the difficulty. */
  budget: number;
  /** Only available scenarios have content and can be played. */
  available: boolean;
}

export interface ScenarioDefinition {
  id: string;
  name: string;
  description: string;
  /** Selects the disaster module (see engine/DisasterRegistry.ts). */
  disasterType: string;
  /** ISO date (YYYY-MM-DD) of the disaster. */
  startDate: string;
  /** Clock hour (0–23) at which the disaster hits; also the daily rollover hour. */
  startHour: number;
  durationDays: number;
  defaultBudget: number;
  climate: {
    /** Annual mean outside air temperature, °C. */
    outsideMeanC: number;
    outsideSeasonalAmplitudeC: number;
    outsideDailyAmplitudeC: number;
    /** Day of year with the coldest weather. */
    coldestDayOfYear: number;
    groundMeanC: number;
    groundSeasonalAmplitudeC: number;
    /** Ground temperature lags the air by this many days. */
    groundLagDays: number;
    daylightHours: Range;
    /** Mean daily clear-sky share and its random spread. */
    sunlight: { mean: number; spread: number };
  };
  baseShelter: {
    foodKcal: number;
    potableWaterL: number;
    potableCapacityL: number;
    batteryCapacityWh: number;
    batteryChargeFraction: number;
    medicalUnits: number;
    fuelL: number;
    temperatureC: number;
    humidity: number;
    airQuality: number;
  };
  /** Disaster-specific parameters, read by the disaster module. */
  disaster: Record<string, unknown>;
  /**
   * This scenario's own values for any of the shared settings (simulation-config.json): its
   * sectors to search, lockdown, rescue… Objects are merged key by key; lists and numbers replace.
   */
  config?: DeepPartial<SimulationConfig>;
  /** The equipment on sale in this scenario (catalogue ids); all of it when absent. */
  equipment?: string[];
}

/** Any part of `T`, nested objects included (lists are taken whole). */
export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

export interface EarthquakeParameters {
  magnitude: number;
  /** 0–1 overall intensity at the shelter. Scales all damage. */
  severity: number;
  structuralDamage: Range;
  equipmentDamage: Range;
  /** Base probability (× vulnerability × severity) that an item fails outright. */
  equipmentFailureChance: number;
  potableLossFraction: Range;
  foodLossFraction: Range;
  injuryChance: number;
  injury: Range;
  aftershocks: {
    /** Omori law: rate(t) = productivity / (t + c)^p events per day, t in days. */
    productivity: number;
    c: number;
    p: number;
    /** Aftershock damage relative to the main shock. */
    damageScale: Range;
    minHoursBetween: number;
  };
}

/** Kinds of moments that weigh on the survivor's mind (negative) or lift it (positive). */
export type StressKind =
  | 'trauma'
  | 'injury'
  | 'outage'
  | 'breakdown'
  | 'suppliesOut'
  | 'badNews'
  | 'crack'
  | 'hope'
  | 'tripSuccess'
  | 'repair'
  | 'recovered'
  | 'lightsBack';

/** A slow pull of the psychological share toward `target` while a condition lasts. */
export interface StressCondition {
  /** Hours the condition must last before it weighs (awake, at home). */
  graceHours: number;
  target: number;
  /** Fraction of the gap to `target` closed per hour. */
  ratePerHour: number;
}

export interface StressConfig {
  /** The most Fatigue that psychological stress can account for. */
  max: number;
  /** Fatigue points per moment: positive adds, negative relieves. */
  events: Record<StressKind, number>;
  /** The same kind again within this many hours counts half as much as the time before. */
  repeatWindowHours: number;
  /** Awake at home without light (no power to the lights and no lit lantern). */
  dark: StressCondition;
  /** No radio broadcast heard. */
  silence: StressCondition;
  recovery: {
    /** Per hour awake at home with light, or asleep, when nothing bad happened lately. */
    litAwakePerHour: number;
    asleepPerHour: number;
    /** Hours after a negative moment before the mind starts to settle. */
    calmHours: number;
  };
  /** Energy recovered in sleep is cut by this × (share / 100). */
  sleepEnergyPenalty: number;
}

export interface SimulationConfig {
  schemaVersion: number;
  defaultDecisions: DailyDecisions;
  decisionOptions: {
    foodRation: { value: number; label: string }[];
    waterRationL: { value: number; label: string }[];
    activity: { value: ActivityLevel; label: string }[];
    sleep: { value: SleepPriority; label: string }[];
    heating: { value: HeatingLevel; label: string }[];
    ventilation: { value: VentilationLevel; label: string }[];
  };
  /**
   * Real milliseconds per simulated hour (UI pacing): `normal` while asleep or outside, `awake`
   * while the survivor is awake in the shelter (slower, so the day can be followed).
   */
  playback: { normal: number; awake: number };
  schedule: {
    bedtimeHour: number;
    sleepHours: Record<SleepPriority, number>;
    mealHours: number[];
    maintenanceHours: number[];
  };
  human: {
    initial: {
      calorieDebtKcal: number;
      bodyReserveKcal: number;
      waterDeficitL: number;
      energy: number;
      fatigue: number;
      bodyTemperature: number;
      health: number;
      physicalCondition: number;
    };
    nutrition: {
      fullRationKcalPerDay: number;
      basalKcalPerDay: number;
      /** Hourly burn multiplier while awake, by activity. */
      activityFactor: Record<ActivityLevel, number>;
      sleepFactor: number;
      maintenanceFactor: number;
      /** Extra burn per °C below comfortLowC. */
      coldBurnPerDegree: number;
      /** Hunger reaches 100 at this calorie debt. */
      hungerScaleKcal: number;
      /** Body reserves start covering the debt above this level. */
      reserveMobilizationThresholdKcal: number;
      reserveMobilizationKcalPerHour: number;
      /** Metabolism slows to this fraction as reserves run out (adaptation). */
      minMetabolicFactor: number;
      surplusStorageEfficiency: number;
      maxCalorieDebtKcal: number;
    };
    hydration: {
      baseNeedLPerDay: number;
      activityFactor: Record<ActivityLevel, number>;
      heatThresholdC: number;
      heatFactorPerDegree: number;
      /** Water need scales between this and 1 as hydration goes 0 → 100 (renal conservation). */
      minConservationFactor: number;
      /** Hydration reaches 0 at this deficit, litres. */
      criticalDeficitL: number;
    };
    energy: {
      awakeDrainPerHour: Record<ActivityLevel, number>;
      sleepRecoveryPerHour: number;
      minForIntenseActivity: number;
      minForMaintenance: number;
    };
    fatigue: {
      awakeGainPerHour: Record<ActivityLevel, number>;
      sleepRecoveryPerHour: number;
      poorAirExtraPerHour: number;
      /**
       * The psychological share of Fatigue (see StressEngine): what isolation and hardship add
       * to it, how it fades, and how it weighs on rest. Absent: no psychological fatigue.
       */
      stress?: StressConfig;
    };
    comfort: {
      sleepLowC: number;
      sleepHighC: number;
      comfortLowC: number;
      hypothermiaBelowC: number;
      hyperthermiaAboveC: number;
      coldBodyDropPerDegree: number;
      heatBodyRisePerDegree: number;
      bodyTempResponsePerHour: number;
      feverPerSeverity: number;
    };
    health: {
      maxLossPerHour: number;
      dehydrationThreshold: number;
      dehydrationMaxLossPerHour: number;
      starvationReserveFraction: number;
      starvationLossPerHour: number;
      bodyTempToleranceC: number;
      bodyTempLossPerDegreePerHour: number;
      poorAirThreshold: number;
      poorAirMaxLossPerHour: number;
      illnessLossPerHour: number;
      treatedIllnessFactor: number;
      injuryLossPerPointPerHour: number;
      exhaustionThreshold: number;
      exhaustionLossPerHour: number;
      regenPerHour: number;
      sleepRegenMultiplier: number;
    };
    physicalCondition: {
      /** Change per day by activity level. */
      activityPerDay: Record<ActivityLevel, number>;
      malnutritionReserveFraction: number;
      malnutritionMaxLossPerDay: number;
      illnessLossPerDay: number;
      dehydrationLossPerDay: number;
      dehydrationThreshold: number;
      /** Activity gains require hunger below this. */
      trainingHungerLimit: number;
    };
    injury: {
      /** Health lost at once per point of new injury (a wound hurts now, not only over time). */
      healthLossPerPoint: number;
      healPerHour: number;
      treatedHealMultiplier: number;
      treatAbove: number;
    };
    medical: {
      /** Auto-use a unit when health falls below this… */
      careBelowHealth: number;
      /** …at most once per this many hours… */
      careIntervalHours: number;
      /** …restoring this much health. */
      careHealthGain: number;
      /** Health restored when the player uses a unit by hand (it also treats what is untreated). */
      manualHealthGain: number;
      treatedIllnessDurationFactor: number;
    };
  };
  shelter: {
    thermal: {
      /** Thermal mass of air + structure, Wh per °C. */
      heatCapacityWhPerC: number;
      /** Heat loss to the surrounding ground, W per °C. */
      groundLossWPerC: number;
      /** Heat carried by air exchange, W per °C per unit of exchange rate. */
      airExchangeLossWPerC: number;
      bodyHeatW: Record<'asleep' | ActivityLevel, number>;
      generatorWasteHeatW: number;
      heaterW: Record<HeatingLevel, number>;
    };
    air: {
      /** Air-quality points consumed per hour by the occupant, by activity. */
      occupantLoadPerHour: Record<'asleep' | ActivityLevel, number>;
      generatorFumesPerHour: number;
      /** Fraction of indoor air renewed per hour without ventilation. */
      passiveExchange: number;
      /** Extra passive exchange from cracks at 0 structural integrity. */
      crackExchange: number;
      ventilationExchange: Record<VentilationLevel, number>;
      outsideHumidity: number;
      occupantMoisturePerHour: number;
      seepageDecayPerHour: number;
    };
    power: {
      essentialsW: number;
      /** The lights, part of the essentials: off while the survivor sleeps or is out. */
      lightsW: number;
      ventilationW: Record<VentilationLevel, number>;
      batteryChargeEfficiency: number;
      batterySelfDischargePerDay: number;
      /** Battery capacity at 0 condition, as a fraction of nominal. */
      batteryMinCapacityFraction: number;
    };
    equipment: {
      /** Efficiency at 0 condition (scales linearly to 1 at 100). */
      minEfficiency: number;
      humidityWearThreshold: number;
      humidityWearMultiplier: number;
      /** Hours without maintenance after which equipment counts as fully overdue. */
      maintenanceOverdueHours: number;
      repairPerHour: number;
      structureRepairPerHour: number;
      structureRepairCap: number;
      /** Condition a failed item must reach to be put back in service. */
      returnToServiceCondition: number;
      /** Repair efficiency when there is no light (essentials unpowered). */
      darkRepairFactor: number;
    };
    /** The crank lantern found on trips: it runs down while lit and is cranked by hand. */
    lantern: {
      /** Hours of light from a full crank. */
      chargeHours: number;
      /** Fatigue points cranking it costs. */
      crankFatigue: number;
    };
  };
  structure: {
    /** Below this integrity, damaged structure keeps deteriorating slowly. */
    decayThreshold: number;
    decayPerDay: number;
  };
  events: {
    maxRandomEventsPerDay: number;
    logLimit: number;
  };
  /** Radio broadcasts and the world events they announce (rescue sweeps, supply drops). */
  radio: {
    /** Clock hour of the nightly broadcast. */
    broadcastHour: number;
    sweeps: {
      firstDay: number;
      /** Days between the start of one sweep and the next. */
      gapDays: [number, number];
      lengthDays: number;
      /** The radio announces a sweep this many days ahead. */
      noticeDays: number;
      /** Extra rescue weight for a trip that ends during a sweep. */
      rescueWeight: number;
    };
    drops: {
      firstDay: number;
      gapDays: [number, number];
      lengthDays: number;
      /** Supply-finding weights are multiplied by this during a drop. */
      findMultiplier: number;
    };
    /** Plain chatter and forecasts come every this many days when nothing else is on air. */
    chatterEveryDays: number;
    /** Transmitting (see engine/RadioComms.ts). Absent in older configs: the defaults. */
    comms?: CommsConfig;
  };
  /** Trips outside: forced when food or water runs out, or chosen by the player. */
  expedition: {
    /** Share of the scenario (from the start) during which outside is deadly: no forced trips, and a chosen one ends in a severe injury or death (`lockdownTrip`). */
    lockdownFraction: number;
    /** Leave when the food store holds less than this many kcal… */
    foodTriggerKcal: number;
    /** …or drinking water falls below this many litres. */
    waterTriggerL: number;
    /** Length of a forced trip (food or water ran out), in hours. */
    durationHours: number;
    /** The lengths the player can choose for a trip, in hours. */
    durations: number[];
    /**
     * The trip length the outcome weights are tuned for. Longer trips find more (less than in
     * proportion) and face more danger (in proportion); shorter ones the other way round.
     */
    referenceHours: number;
    /** Trips should be back by this hour of the day; coming back later counts as late. */
    returnByHour: number;
    /** Leaving later: getting hurt or killed is this many times as likely. */
    lateRiskMultiplier: number;
    /** After an empty-handed trip, wait this long before going out again. */
    retryAfterHours: number;
    /**
     * Going out before the lockdown ends: never safe. The survivor is killed (`deathChance`) or
     * comes back badly hurt, losing `healthLoss` health.
     */
    lockdownTrip: { healthLoss: number; deathChance: number };
    /** Outcome weights before adjustments (see ExpeditionEngine). */
    weights: Record<ExpeditionOutcome, number>;
    /** Extra rescue weight gained per survival day. */
    rescuePerDay: number;
    /** Extra death weight at 0 health (scales linearly with missing health). */
    deathPerMissingHealth: number;
    /** Each trip lowers the chance of finding supplies by this factor (areas get picked over). */
    depletionPerTrip: number;
    /** The most the survivor can carry back from one trip, in kg (water: 1 kg per litre). */
    carryKg: number;
    /**
     * What every trip takes from the shelter: drinking water and a food ration, all used up along
     * the way (spread over the trip's hours). They take room in the pack.
     */
    supplies: { waterL: number; rationKcal: number };
    /** Energy in a kilo of scavenged food (tins, packets, dry goods). */
    foodKcalPerKg: number;
    /** How full the free room in the pack comes back (at `referenceHours`). */
    findLoad: { cache: [number, number]; supplies: [number, number]; scraps: [number, number] };
    injury: [number, number];
    /** Small mishaps along the way (a cut, a twisted ankle): per hour outside. */
    incidents: { chancePerHour: number; injury: [number, number] };
    /** What the survivor goes out for: it shifts the odds, it guarantees nothing. */
    objectives: Record<ExpeditionObjective, ExpeditionObjectiveConfig>;
    /** Where the survivor heads for (chosen on the map; forced trips and old saves: none). */
    sectors?: Record<SectorId, SectorConfig>;
    sectorRules?: SectorRules;
    /** Signals left outside (signal objective): each makes later trips likelier to end in rescue. */
    signals: { rescueWeightPerSignal: number; maxSignals: number };
    /** Equipment found in the ruins: it takes room in the pack. */
    salvage: {
      /** Chance of finding something, by outcome. */
      chance: { cache: number; supplies: number; scraps: number };
      items: SalvageItem[];
    };
    /**
     * The reward of the optional video during a trip: a relief crate with one sure find, picked
     * among the salvage that would help right now or a box of rations.
     */
    reliefCrate: {
      rations: { name: string; kcal: number; waterL: number; weight: number };
    };
  };
  thresholds: {
    lowWaterDays: number;
    lowFoodDays: number;
    criticalHealth: number;
    milestoneDays: number[];
  };
}

/**
 * Interference. Clarity (0–1) is the signal (radio condition, power) less the static of the hour:
 * jammed channels the first days, rain, a recent aftershock. A roll per message then decides
 * how it comes through; bands are shares of the roll (`…Weak` bands grow as clarity drops).
 */
export interface InterferenceConfig {
  crowdedStatic: number;
  rainStatic: number;
  aftershockStatic: number;
  aftershockHours: number;
  maxStatic: number;
  /** Signal quality shown: static from this share up is "heavy interference". */
  heavyStatic: number;
  /** Clarity from which the signal is clear, or weak (below: very weak). */
  clearFrom: number;
  weakFrom: number;
  /** Incoming messages: clear below `clear × clarity`, then partial, garbled, unintelligible; the rest is lost. */
  incoming: {
    clear: number;
    partial: number;
    garbled: number;
    garbledWeak: number;
    unintelligible: number;
    unintelligibleWeak: number;
  };
  /** Calls picked up: understood in full below `full + fullPerClarity × clarity`, then partly. */
  outgoing: { full: number; fullPerClarity: number; partial: number };
  /** An answer lost in the static is sent again this many times, this many hours apart. */
  answerRetries: number;
  retryHours: number;
}

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'kettlebell'
  | 'bodyweight'
  | 'band'
  | 'other';

/** Determines which fields a set has. */
export type ExerciseType =
  | 'weight_reps'
  | 'weighted_bodyweight'
  | 'assisted_bodyweight'
  | 'reps_only'
  | 'duration'
  | 'distance_duration';

export type BodyPart = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core' | 'cardio' | 'fullbody';

export type Muscle =
  | 'chest'
  | 'frontDelts'
  | 'sideDelts'
  | 'rearDelts'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'lats'
  | 'traps'
  | 'upperBack'
  | 'lowerBack'
  | 'abs'
  | 'obliques'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'adductors'
  | 'calves';

/** How much a muscle works in an exercise: 1 = prime mover, 0.5 = strong synergist, 0.25 = stabiliser. */
export type MuscleLoad = Partial<Record<Muscle, number>>;

export interface Exercise {
  /** Last change, for merging copies of the data (sync, backups). */
  updatedAt?: number;
  id: string;
  name: string;
  equipment: Equipment;
  type: ExerciseType;
  bodyPart: BodyPart;
  primary: Muscle[];
  secondary: Muscle[];
  /** Fractional involvement per muscle. Derived from primary/secondary when missing. */
  load?: MuscleLoad;
  instructions?: string[];
  custom?: boolean;
}

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';

export interface WorkoutSet {
  id: string;
  type: SetType;
  /** Always stored in kg. */
  weight?: number;
  reps?: number;
  durationSec?: number;
  /** Always stored in km. */
  distance?: number;
  rpe?: number;
  done: boolean;
  /** When the set was ticked off (ms). Lets the app measure today's real pace. Older sets have none. */
  completedAt?: number;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  sets: WorkoutSet[];
  notes?: string;
  /** Exercises sharing the same supersetId are performed back to back. */
  supersetId?: string;
  restSec?: number;
}

export interface Workout {
  /** Last change, for merging copies of the data (sync, backups). */
  updatedAt?: number;
  id: string;
  name: string;
  startedAt: number;
  finishedAt?: number;
  exercises: WorkoutExercise[];
  notes?: string;
  routineId?: string;
}

export interface RoutineSet {
  type: SetType;
  weight?: number;
  reps?: number;
  durationSec?: number;
  distance?: number;
}

export interface RoutineExercise {
  id: string;
  exerciseId: string;
  sets: RoutineSet[];
  restSec?: number;
  supersetId?: string;
  notes?: string;
}

export interface Routine {
  /** Last change, for merging copies of the data (sync, backups). */
  updatedAt?: number;
  id: string;
  name: string;
  folder?: string;
  notes?: string;
  exercises: RoutineExercise[];
  createdAt: number;
}

export type MeasurementType =
  | 'bodyweight'
  | 'bodyfat'
  | 'neck'
  | 'shoulders'
  | 'chest'
  | 'waist'
  | 'hips'
  | 'bicepsL'
  | 'bicepsR'
  | 'forearm'
  | 'thighL'
  | 'thighR'
  | 'calf';

export interface Measurement {
  /** Last change, for merging copies of the data (sync, backups). */
  updatedAt?: number;
  id: string;
  type: MeasurementType;
  /** kg for bodyweight, % for bodyfat, cm for the rest. */
  value: number;
  date: number;
}

export type Unit = 'kg' | 'lb';

export type Goal = 'strength' | 'muscle' | 'fitness' | 'weightloss';
/** What the training is mainly for. Drives default rep ranges for the progression engine. */
export type Focus = 'strength' | 'hypertrophy' | 'both';

/** What the body is doing: losing weight, holding it, or gaining. Shifts the suggested rep ranges. */
export type Phase = 'cut' | 'maintain' | 'bulk';

/** Per-exercise progression target. Stored in Settings so it follows the exercise across workouts and sync. */
export interface ExerciseTarget {
  repMin: number;
  repMax: number;
  /** Working sets per session. */
  sets: number;
  /** Target reps in reserve on the last set. */
  rir?: number;
  /** Starting working weight in kg, used when the exercise has no history yet. */
  startWeight?: number;
  /** Load added when the top of the range is reached, in kg. Default depends on the exercise. */
  increment?: number;
  /** Reps below the bottom of the range that still count as inside it. Used for recommended ranges; your own are strict. */
  tolerance?: number;
  focus?: Focus;
}

/** What was eaten on one day, and any extra activity that raises that day's goal. */
export interface DayCalories {
  /** Calories eaten, entered by hand. Missing means not logged. */
  eaten?: number;
  /** Extra calories added to this day's goal for activity other than a logged workout (a long walk, a run). */
  extra?: number;
}

export interface CalorieSettings {
  /** Daily goal on a rest day, kcal. */
  goal?: number;
  /** Added to the goal on days with a finished workout, kcal. */
  workoutBonus?: number;
  /** By local date, YYYY-MM-DD. */
  log?: Record<string, DayCalories>;
}

export type Experience = 'beginner' | 'intermediate' | 'advanced';
export type Sex = 'm' | 'f';

export interface Settings {
  /** Last change, for merging copies of the data (sync, backups). */
  updatedAt?: number;
  name: string;
  sex?: Sex;
  /** Used for age-adjusted strength standards. */
  birthYear?: number;
  goal: Goal;
  /** Optional; defaults to 'both'. */
  trainingFocus?: Focus;
  /** Cutting, maintaining or bulking. Optional; treated as maintaining. */
  phase?: Phase;
  /** Weekly calorie tracking: daily goal, workout bonus and the log. */
  calories?: CalorieSettings;
  /** Progression targets by exercise id. Missing entries use defaults for the training focus. */
  exerciseTargets?: Record<string, ExerciseTarget>;
  experience: Experience;
  onboarded: boolean;
  /** Equipment available for the workout generator. */
  equipment: Equipment[];
  unit: Unit;
  defaultRestSec: number;
  autoStartRest: boolean;
  sound: boolean;
  vibrate: boolean;
  weeklyGoal: number;
  /** [weekStart, goal] pairs, ascending. Keeps past weeks judged by the goal they had. */
  goalLog?: [number, number][];
  /** Last league week whose result the user has seen. */
  leagueSeenWeek?: number;
  barWeightKg: number;
  /** Available plates in kg (per side). */
  plates: number[];
  theme: 'dark' | 'light' | 'system';
  /** Decorative background behind the pages. */
  background?: 'none' | 'topo';
  showRpe: boolean;
  smartCoach: boolean;
  /** When the user last saved a backup file (ms). */
  lastBackupAt?: number;
  /** Backup reminder is hidden until this time (ms). */
  backupSnoozeUntil?: number;
}

export interface RestTimer {
  startedAt: number;
  endsAt: number;
  durationSec: number;
}

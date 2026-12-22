import type {
  AgentCard,
  BrainStatus,
  HabitsState,
  ProjectEntry,
  Settings,
  TaskList,
  Todo,
  UiConfig,
} from '@shared/protocol';

export type PositionSort = 'value' | 'day' | 'pnl';

/** What the window knows: data from the server plus its own view state. */
export interface WindowState {
  agents: Record<string, AgentCard>;
  ui: UiConfig;
  projects: ProjectEntry[];
  tasks: TaskList;
  todos: Todo[];
  settings: Partial<Settings>;
  brain: Partial<BrainStatus>;
  habits?: HabitsState | null;
  hasHabits?: boolean;
  online?: boolean;
  /** The server has the terminal turned on. */
  terminal?: boolean;
  /** Continuous listening (V), remembered in localStorage. */
  continuous: boolean;
  speaking: boolean;
  thinking: boolean;
  hearing: boolean;
  /** Push-to-talk is held. */
  ptt: boolean;
  /** Voice activity detected while listening continuously. */
  vadActive?: boolean;
  /** 16 kHz frames recorded while push-to-talk is held. */
  frames: Float32Array[];
  micLevel: number;
  micPeak?: number;
  outLevel: number;
  lastFrame?: number;
  /** The streamed reply; "\u0001" separates text blocks. */
  reply: string;
  /** The right panel tab: todo, queue, habits, work, notes or a project id. */
  tab: string;
  proj: string | null;
  sort: PositionSort;
  openPos: string | null;
  /** Phone: a reply arrived while another view was open. */
  unread?: boolean;
  dbg?: { n: number; p: number; l: number; at: number } | null;
}

export const S: WindowState = {
  agents: {},
  ui: {},
  projects: [],
  tasks: { own: [], external: [] },
  todos: [],
  settings: {},
  brain: {},
  continuous: localStorage.getItem('sentinel.continuous') === '1',
  speaking: false,
  thinking: false,
  hearing: false,
  ptt: false,
  frames: [],
  micLevel: 0,
  outLevel: 0,
  reply: '',
  tab: 'todo',
  proj: null,
  sort: 'value',
  openPos: null,
};

/** Tabs of the right panel that are not projects. */
export const FIXED_TABS = ['todo', 'queue', 'habits', 'work', 'notes'];

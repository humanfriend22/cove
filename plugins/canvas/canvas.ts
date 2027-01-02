// https://developerdocs.instructure.com/services/canvas/basics
import { SettingError } from '@cove/sdk/server';

const TIMEOUT_MS = 30_000;
// The most that Canvas gives
const PER_PAGE = '100';

// Only what the plugin uses. Canvas sends much more

export interface CanvasCourse {
  id: number;
  // Left out when the course's dates keep the user from opening it
  name?: string;
  // Without the scores when the teacher hides them
  enrollments?: {
    type: string;
    computed_current_score?: number | null;
    computed_current_grade?: string | null;
  }[];
}

interface Lockable {
  lock_explanation?: string;
}

export interface CanvasAssignment extends Lockable {
  id: number;
  name: string;
  description: string | null;
  due_at: string | null;
  points_possible: number | null;
  html_url: string;
  quiz_id?: number;
  // Quizzes made with New Quizzes, which have no quiz_id
  is_quiz_lti_assignment?: boolean;
  discussion_topic?: { id: number };
  submission?: {
    submitted_at: string | null;
    score: number | null;
    grade: string | null;
    late: boolean;
    missing: boolean;
    excused: boolean | null;
  };
}

export interface CanvasModuleItem {
  id: number;
  title: string;
  type: string;
  position: number;
  indent: number;
  content_id?: number;
  html_url?: string;
  url?: string;
  external_url?: string;
  quiz_lti?: boolean;
  completion_requirement?: { completed?: boolean };
}

export interface CanvasModule {
  id: number;
  name: string;
  position: number;
  unlock_at: string | null;
  // Left out when there are more than 100
  items?: CanvasModuleItem[];
}

export interface CanvasEvent {
  id: number;
  title: string;
  description: string | null;
  start_at: string | null;
  end_at: string | null;
  all_day: boolean;
  all_day_date: string | null;
  html_url: string;
  // Whether events of the user's section, which are in the list too, take its place
  hidden: boolean;
}

export interface CanvasContent extends Lockable {
  body?: string | null;
  message?: string | null;
  description?: string | null;
}

export class RateLimitError extends Error {}

class AnswerError extends Error {
  readonly status: number;

  constructor(status: number, reason: string | undefined) {
    super(`Canvas answered ${status}${reason ? `: ${reason}` : ''}`);
    this.status = status;
  }
}

function parseAddress(address: string) {
  const url = URL.parse(address.includes('://') ? address : `https://${address}`);
  // The token must not be sent where others can read it
  if (url?.protocol !== 'https:') {
    throw new SettingError(`"${address}" is not an address of Canvas`, {
      setting: 'address',
      details: 'Enter the address you open Canvas at, such as "school.instructure.com".',
    });
  }
  return url.origin;
}

const findNextPage = (response: Response) => /<([^>]+)>;\s*rel="next"/.exec(response.headers.get('link') ?? '')?.[1];

async function readProblem(response: Response) {
  const text = await response.text();
  if (response.status === 429 || (response.status === 403 && text.includes('Rate Limit Exceeded'))) {
    return new RateLimitError('Canvas got too many requests');
  }
  let reason: string | undefined;
  try {
    reason = (JSON.parse(text) as { errors?: { message?: string }[] }).errors?.[0]?.message;
  } catch {
    // Not every error is JSON
  }
  return new AnswerError(response.status, reason);
}

export class Canvas {
  readonly #origin: string;
  readonly #token: string;

  constructor(address: string, token: string) {
    this.#origin = parseAddress(address.trim());
    this.#token = token.trim();
  }

  async listCourses() {
    try {
      const courses = await this.#list<CanvasCourse>('courses', {
        enrollment_state: 'active',
        'include[]': 'total_scores',
      });
      return courses.filter(({ name }) => name !== undefined);
    } catch (error) {
      // For one course it can also mean that the user may not see something
      if (!(error instanceof AnswerError) || error.status !== 401) throw error;
      throw new SettingError('Canvas did not accept the access token', {
        setting: 'token',
        details: `${error.message} Make a new one in Canvas under Account > Settings > New Access Token.`,
      });
    }
  }

  listAssignments(course: string) {
    return this.#list<CanvasAssignment>(`courses/${course}/assignments`, { 'include[]': 'submission' });
  }

  async listModules(course: string) {
    const modules: Required<CanvasModule>[] = [];
    for (const module of await this.#list<CanvasModule>(`courses/${course}/modules`, { 'include[]': 'items' })) {
      const items = module.items ?? (await this.#list(`courses/${course}/modules/${module.id}/items`));
      modules.push({ ...module, items });
    }
    return modules;
  }

  async listEvents(course: string) {
    const events = await this.#list<CanvasEvent>('calendar_events', {
      type: 'event',
      // Otherwise Canvas gives only those of today
      all_events: 'true',
      'context_codes[]': `course_${course}`,
    });
    return events.filter(({ hidden }) => !hidden);
  }

  async read(url: string) {
    return (await (await this.#request(url)).json()) as CanvasContent;
  }

  async #list<T>(path: string, query: Record<string, string> = {}) {
    const all: T[] = [];
    const search = new URLSearchParams({ ...query, per_page: PER_PAGE }).toString();
    let url: string | undefined = `${this.#origin}/api/v1/${path}?${search}`;
    while (url) {
      const response = await this.#request(url);
      all.push(...((await response.json()) as T[]));
      url = findNextPage(response);
    }
    return all;
  }

  async #request(url: string) {
    // The user can edit an address that was saved, and the token is only for Canvas
    if (URL.parse(url)?.origin !== this.#origin) throw new Error(`${url} is not on ${this.#origin}`);
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${this.#token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((cause: unknown) => {
      throw new Error(`${this.#origin} could not be reached`, { cause });
    });
    if (!response.ok) throw await readProblem(response);
    if (!response.headers.get('content-type')?.includes('json')) {
      throw new Error(`${this.#origin} did not answer as Canvas does`);
    }
    return response;
  }
}

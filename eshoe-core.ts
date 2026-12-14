/**
 * The desk's eShoe work: sign-in, class setup and player entry.
 *
 * eShoe keeps an event's classes and players behind a login, so the desk holds
 * one eShoe session and reads its pages with it. That session is passed in and
 * out of every call here, because this module has no storage of its own: the
 * Vite middleware keeps it in the machine's temp folder for development, and a
 * deployed desk keeps it in the director's browser. Nothing here imports Node,
 * Vite or Workers, so both of those can use it unchanged.
 */
const BASE = "https://www.nhpa-eshoe.com";
const TIMEOUT_MS = 20_000;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

/** eShoe's cookies by name, and the name eShoe prints in its header. */
export type EshoeSession = { user: string; jar: Map<string, string> };

export function newSession(): EshoeSession {
  return { user: "", jar: new Map() };
}

/**
 * The session as one header value, so it can travel to a browser and back.
 * It holds eShoe's session cookie and never the password.
 */
export function serializeSession(session: EshoeSession): string {
  const jar: Array<[string, string]> = [...session.jar];
  return encodeURIComponent(JSON.stringify({ user: session.user, jar }));
}

export function parseSession(raw: string | null | undefined): EshoeSession {
  const session = newSession();
  if (!raw) return session;
  let text = raw;
  try {
    text = decodeURIComponent(raw);
  } catch {
    text = raw;
  }
  try {
    const record = JSON.parse(text) as { user?: unknown; jar?: unknown };
    if (typeof record.user === "string" && record.user) session.user = record.user;
    if (Array.isArray(record.jar)) {
      for (const pair of record.jar) {
        if (!Array.isArray(pair)) continue;
        const [name, value] = pair as unknown[];
        if (typeof name === "string" && typeof value === "string") {
          session.jar.set(name, value);
        }
      }
    }
  } catch {
    // Not a session, which is the usual start.
  }
  return session;
}

export type SessionState = { signedIn: boolean; user: string };

export function sessionState(session: EshoeSession): SessionState {
  return { signedIn: Boolean(session.user), user: session.user };
}

/**
 * Confirm a saved session still opens eShoe's own pages.
 *
 * eShoe ends a session on its own now and then. Without this check the desk
 * would say it is signed in and then fail every read and write.
 */
export async function verifySession(session: EshoeSession): Promise<boolean> {
  if (!session.user) return false;
  let html = "";
  try {
    const home = await eshoe(session, "/Home");
    html = await home.text();
  } catch {
    // A read that did not arrive is no proof the session is gone.
    return true;
  }
  if (html.includes("/Identity/Account/Logout")) return true;
  session.jar = new Map();
  session.user = "";
  return false;
}

/** One class as eShoe lists it. */
export type ClassSummary = {
  eventClassId: number;
  code: string;
  name: string;
  shoes: number | null;
};

/** One class as eShoe's own form takes it. */
export type ClassForm = {
  eventId: number;
  /** `0` makes a new class; anything else edits that one. */
  eventClassId: number;
  code: string;
  name: string;
  /** `YYYY-MM-DDTHH:MM:SS`. Null keeps the time eShoe has on the class. */
  timeOfPlay: string | null;
  handicapPct: number;
  /** 1-8, the order eShoe offers. */
  tieBreaker: number;
  /** 1 round robin, 2 single elimination, 3 double elimination. */
  pairing: number;
  /** 1 shoes, 2 points. */
  gameEnd: number;
  endAt: number;
  /** `1-2` or `1,2,3,4`. Null keeps eShoe's courts; empty clears them. */
  courts: string | null;
  /** `NN` any, `MX` mixed, `AM` men, and so on. Null keeps eShoe's. */
  division: string | null;
};

/** One class as eShoe's edit form has it. */
export type ClassDetail = {
  eventClassId: number;
  code: string;
  name: string;
  /** `YYYY-MM-DDTHH:MM:SS.000`, the shape eShoe's form posts. */
  timeOfPlay: string;
  handicapPct: number;
  /** 1-8. */
  tieBreaker: number;
  /** 1 round robin, 2 single, 3 double elimination. */
  pairing: number;
  /** 1 shoes, 2 points. */
  gameEnd: number;
  endAt: number;
  courts: string;
  division: string;
};

/** One player on the eShoe event, as the players page shows them. */
export type EventPlayerRow = {
  eventPlayerId: number;
  /** The player's eShoe card number, which is the id the desk keeps. */
  card: string;
  name: string;
  /** The event team the player is on, or an empty string when none. */
  team: string;
  division: string;
  entryPct: number | null;
  /** The class the player is in, or an empty string when none. */
  className: string;
};

/**
 * The columns the players page prints, in its own order.
 *
 * eShoe adds a Team column once the event has teams, which moves every column
 * after it, so the row is read by the heading and not by a fixed position.
 */
function playerColumns(html: string): string[] {
  const head = /<thead[^>]*>([\s\S]*?)<\/thead>/i.exec(html)?.[1] ?? "";
  const wanted = ["Card", "Name", "Team", "Charter", "Division", "Entry%", "Class"];
  const found = [...head.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)]
    .map((cell) => strip(cell[1]))
    .filter((label) => wanted.includes(label));
  return found.length >= 3
    ? found
    : ["Card", "Name", "Charter", "Division", "Entry%", "Class"];
}

/** The token Razor Pages put in every form, in either attribute order. */
function tokenFrom(html: string): string {
  const first =
    /name="__RequestVerificationToken"[^>]*value="([^"]+)"/i.exec(html) ??
    /value="([^"]+)"[^>]*name="__RequestVerificationToken"/i.exec(html);
  return first?.[1] ?? "";
}

function strip(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first thing eShoe complains about, or null when the page has no error. */
function firstError(html: string): string | null {
  const blocks: string[] = [];
  const summary =
    /<div class="[^"]*validation-summary-errors[^"]*">([\s\S]*?)<\/div>/i.exec(
      html,
    );
  if (summary) blocks.push(summary[1]);
  const field =
    /<span class="[^"]*field-validation-error[^"]*">([\s\S]*?)<\/span>/i.exec(
      html,
    );
  if (field) blocks.push(field[1]);

  for (const block of blocks) {
    const text = strip(block);
    if (text) return text;
  }
  return null;
}

/** `Set-Cookie` as a list, whatever the runtime's `Headers` supports. */
function setCookies(headers: Headers): string[] {
  const withList = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withList.getSetCookie === "function") {
    return withList.getSetCookie();
  }
  const raw = headers.get("set-cookie");
  // A joined header breaks on the comma in `Expires`, but not on the one that
  // starts the next cookie, which always follows a `; ` and a name.
  return raw ? raw.split(/,(?=\s*[^;,]+=)/) : [];
}

function absorb(session: EshoeSession, response: Response): void {
  for (const line of setCookies(response.headers)) {
    const pair = line.split(";")[0];
    const split = pair.indexOf("=");
    if (split <= 0) continue;
    const name = pair.slice(0, split).trim();
    const value = pair.slice(split + 1).trim();
    const expired = /expires=thu,\s*01\s*jan\s*1970/i.test(line);
    if (!name || expired || value === "") session.jar.delete(name);
    else session.jar.set(name, value);
  }
}

function cookieHeader(session: EshoeSession): string {
  return [...session.jar]
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

/** One call to eShoe, carrying the session's cookies and storing what it sets. */
async function eshoe(
  session: EshoeSession,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("user-agent", UA);
  if (!headers.has("accept")) {
    headers.set(
      "accept",
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    );
  }
  headers.set("accept-language", "en-US,en;q=0.9");
  headers.set("upgrade-insecure-requests", "1");
  if (session.jar.size > 0) headers.set("cookie", cookieHeader(session));

  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
    redirect: init.redirect ?? "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  absorb(session, response);
  return response;
}

/**
 * The headers a browser sends when it submits one of eShoe's forms.
 *
 * eShoe sits behind a filter that turns away requests which do not look like a
 * browser. The form values are what make a save work; these headers only keep
 * the request from being refused before eShoe reads them.
 */
function formHeaders(): Headers {
  return new Headers({
    "content-type": "application/x-www-form-urlencoded",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    origin: BASE,
    referer: `${BASE}/Identity/Account/Login`,
    "sec-fetch-site": "same-origin",
    "sec-fetch-mode": "navigate",
    "sec-fetch-user": "?1",
    "sec-fetch-dest": "document",
    "upgrade-insecure-requests": "1",
  });
}

function isLoginWall(html: string): boolean {
  return (
    html.includes("Identity/Account/Login") &&
    html.includes('name="Input.Password"')
  );
}

/** Sign in and confirm it took. Throws with eShoe's own message on failure. */
export async function signIn(
  session: EshoeSession,
  username: string,
  password: string,
): Promise<SessionState> {
  session.jar = new Map();
  session.user = "";

  const page = await eshoe(session, "/Identity/Account/Login");
  const html = await page.text();
  const token = tokenFrom(html);
  if (!token) throw new Error("eShoe did not send a login form.");

  const answer = await eshoe(session, "/Identity/Account/Login", {
    method: "POST",
    headers: formHeaders(),
    body: new URLSearchParams({
      "Input.Username": username,
      "Input.Password": password,
      "Input.RememberMe": "false",
      __RequestVerificationToken: token,
    }),
    redirect: "manual",
  });

  const location = answer.headers.get("location") ?? "";
  if (answer.status >= 200 && answer.status < 300) {
    const body = await answer.text();
    throw new Error(
      firstError(body) ?? "eShoe did not accept that username and password.",
    );
  }
  if (answer.status === 403) {
    throw new Error(
      "eShoe refused the sign-in with a 403. Try again in a moment, or open eShoe in a tab and sign in there first.",
    );
  }
  if (answer.status >= 400) {
    throw new Error(`eShoe refused the sign-in with a ${answer.status}.`);
  }
  if (location.includes("Identity/Account/Login")) {
    throw new Error("eShoe did not accept that username and password.");
  }

  // A session is only useful if the director's own pages open with it.
  const home = await eshoe(session, "/Home");
  const homeHtml = await home.text();
  if (!homeHtml.includes("/Identity/Account/Logout")) {
    session.jar = new Map();
    throw new Error(
      home.status === 403
        ? "eShoe opened the account but refused its pages with a 403."
        : "eShoe accepted the login but opened no session.",
    );
  }

  session.user =
    /Hello\s+([^<]+)!/i.exec(homeHtml)?.[1]?.trim() ?? username;
  return sessionState(session);
}

/** End the session, here and at eShoe. A failed sign-out still drops the jar. */
export async function signOut(session: EshoeSession): Promise<void> {
  try {
    if (session.jar.size > 0) {
      const home = await eshoe(session, "/Home");
      const token = tokenFrom(await home.text());
      if (token) {
        await eshoe(session, "/Identity/Account/Logout?returnUrl=%2FHome", {
          method: "POST",
          headers: formHeaders(),
          body: new URLSearchParams({ __RequestVerificationToken: token }),
          redirect: "manual",
        });
      }
    }
  } finally {
    session.jar = new Map();
    session.user = "";
  }
}

function signedIn(session: EshoeSession): void {
  if (!session.user) throw new Error("Sign in to eShoe first.");
}

function sessionEnded(session: EshoeSession): void {
  session.jar = new Map();
  session.user = "";
}

/**
 * eShoe's class list for an event, read past any cache.
 *
 * The read uses a different query each time, so a class that eShoe has just
 * saved shows up at once instead of waiting for a cached copy.
 */
export async function eshoeClassList(eventId: number): Promise<ClassSummary[]> {
  try {
    const response = await fetch(
      `${BASE}/api/EventClasses/${eventId}?_=${Date.now()}`,
      {
        headers: {
          accept: "application/json",
          "cache-control": "no-cache, no-store",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!response.ok) return [];
    const wire: unknown = await response.json();
    if (!Array.isArray(wire)) return [];
    return (
      wire as Array<{
        eventClassId?: number;
        classCode?: string | null;
        classDescription?: string | null;
        endAtShoesPoints?: number | null;
      }>
    )
      .filter((entry) => typeof entry.eventClassId === "number")
      .map((entry) => ({
        eventClassId: entry.eventClassId as number,
        code: (entry.classCode ?? "").trim(),
        name: (entry.classDescription ?? entry.classCode ?? "").trim(),
        shoes:
          typeof entry.endAtShoesPoints === "number" &&
          entry.endAtShoesPoints > 0
            ? entry.endAtShoesPoints
            : null,
      }));
  } catch {
    return [];
  }
}

/**
 * The classes eShoe itself shows for an event, read from the signed-in
 * players page.
 *
 * That page holds a `ClassFilter` list of every class on the event with the id
 * eShoe uses for it. It is the same list the director sees on the site, so a
 * class the desk has just saved shows up here without waiting for the public
 * API's copy to change.
 */
export async function eshoeSessionClassList(
  session: EshoeSession,
  eventId: number,
): Promise<ClassSummary[]> {
  signedIn(session);

  const page = await eshoe(
    session,
    `/Home/MyEvents/MyEventPlayers?EventId=${eventId}&EventClassId=1&DivisionCode=1`,
  );
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }

  const select = /<select[^>]*id="ClassFilter"[^>]*>([\s\S]*?)<\/select>/i.exec(
    html,
  );
  if (!select) return [];

  const classes: ClassSummary[] = [];
  const options = select[1].matchAll(/value="(\d+)"[^>]*>([^<]*)</gi);
  for (const option of options) {
    const label = strip(option[2]);
    if (!label || /all classes/i.test(label)) continue;
    const id = Number(option[1]);
    if (!Number.isFinite(id) || id <= 0) continue;
    classes.push({ eventClassId: id, code: label, name: label, shoes: null });
  }
  return classes;
}

/**
 * eShoe's list, asked up to four times, because a save can take a moment.
 *
 * eShoe's own class list prints the class name and its public API prints the
 * code, so both are looked for.
 */
async function classOnEshoe(
  session: EshoeSession,
  eventId: number,
  names: string[],
): Promise<ClassSummary[] | null> {
  const wanted = names
    .map((entry) => entry.trim().toUpperCase())
    .filter((entry) => entry !== "");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 700);
      });
    }
    let classes: ClassSummary[] = [];
    if (session.user) {
      try {
        classes = await eshoeSessionClassList(session, eventId);
      } catch {
        classes = [];
      }
    }
    if (classes.length === 0) classes = await eshoeClassList(eventId);
    const found = classes.some(
      (entry) =>
        wanted.includes(entry.code.trim().toUpperCase()) ||
        wanted.includes(entry.name.trim().toUpperCase()),
    );
    if (found) return classes;
    // An empty list can mean the read failed, not that the class is missing.
    if (classes.length === 0) continue;
    return null;
  }
  return null;
}

/**
 * Every player eShoe has on an event, read from its players page.
 *
 * That page holds one row per entry, with the card number, the name, the
 * division, the entry percentage and the class. It is also the page eShoe's
 * own script uses to add a player, so the desk reads it the same way.
 */
export async function eshoeEventPlayers(
  session: EshoeSession,
  eventId: number,
): Promise<EventPlayerRow[]> {
  signedIn(session);

  const page = await eshoe(
    session,
    `/Home/MyEvents/MyEventPlayers?EventId=${eventId}&EventClassId=1&DivisionCode=1`,
  );
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }

  const columns = playerColumns(html);
  const rows: EventPlayerRow[] = [];
  for (const row of html.matchAll(
    /<tr id="EventPlayer(\d+)">([\s\S]*?)<\/tr>/gi,
  )) {
    const eventPlayerId = Number(row[1]);
    if (!Number.isFinite(eventPlayerId)) continue;
    const cells = [...row[2].matchAll(/<span[^>]*>&nbsp;([^<]*)<\/span>/gi)].map(
      (cell) => strip(cell[1]),
    );
    if (cells.length < 2) continue;
    const at = (label: string) => {
      const index = columns.indexOf(label);
      return index >= 0 ? (cells[index] ?? "") : "";
    };
    const percentage = Number(at("Entry%"));
    rows.push({
      eventPlayerId,
      card: at("Card"),
      name: at("Name"),
      team: at("Team"),
      division: at("Division"),
      entryPct: Number.isFinite(percentage) ? percentage : null,
      className: at("Class"),
    });
  }
  return rows;
}

/**
 * Put one player on the event, in the class when one is given.
 *
 * eShoe's own players page adds a player by opening this address, so the desk
 * does the same: the answer is the players page again, with the player on it.
 * Class `0` leaves the player in no class, which is `EventClassId=1`.
 */
export async function addEshoePlayer(
  session: EshoeSession,
  eventId: number,
  playerId: number,
  classId: number,
  division: string,
): Promise<void> {
  signedIn(session);

  const page = await eshoe(
    session,
    `/Home/MyEvents/AddPlayerToEvent?EventId=${eventId}&EventClassId=${
      classId > 0 ? classId : 1
    }&DivisionCode=${encodeURIComponent(division || "1")}&PlayerId=${playerId}`,
  );
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }
  if (page.status >= 400) {
    throw new Error(
      firstError(html) ?? `eShoe answered ${page.status} for player ${playerId}.`,
    );
  }
}

/**
 * Put players that have no class yet into one class.
 *
 * eShoe's own page works off a class filter: with a class chosen, the players
 * page lists the players still waiting for one, each with a tick box, and the
 * Save button posts them to `SaveClassAssignment`. The add-player address does
 * not carry the class, so this second call is what puts a player in it.
 */
export async function assignEshoePlayers(
  session: EshoeSession,
  eventId: number,
  classId: number,
  eventPlayerIds: number[],
): Promise<void> {
  signedIn(session);
  if (classId <= 0) throw new Error("Add the class to eShoe first.");

  const page = await eshoe(
    session,
    `/Home/MyEvents/MyEventPlayers?EventId=${eventId}&EventClassId=${classId}&DivisionCode=1`,
  );
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }
  const token = tokenFrom(html);
  if (!token) throw new Error("eShoe did not send the players form.");

  // The form posts eShoe's own event-player ids, but the desk knows players by
  // their card number, so each row is read for both.
  const wanted = new Set(eventPlayerIds);
  const waiting = [...html.matchAll(/<tr id="EventPlayer(\d+)">([\s\S]*?)<\/tr>/g)]
    .map((row) => ({
      eventPlayerId: Number(row[1]),
      card: /<span[^>]*>&nbsp;([^<]*)<\/span>/.exec(row[2])?.[1]?.trim() ?? "",
    }))
    .filter((row) => wanted.has(Number(row.card)))
    .map((row) => row.eventPlayerId);
  if (waiting.length === 0) {
    throw new Error(
      "eShoe does not list this player as waiting for a class. It may already be in another class.",
    );
  }

  const body = new URLSearchParams();
  body.set("EventId", String(eventId));
  body.set("FilterDivisionCode", "1");
  body.set("FilterClassId", String(classId));
  waiting.forEach((id, index) => {
    body.set(`EventPlayers[${index}].EventPlayerId`, String(id));
    body.set(`EventPlayers[${index}].ClassIsAssigned`, "true");
  });
  body.set("__RequestVerificationToken", token);

  const answer = await eshoe(session, "/Home/MyEvents/SaveClassAssignment", {
    method: "POST",
    headers: formHeaders(),
    body,
    redirect: "manual",
  });
  if (answer.status >= 200 && answer.status < 400) return;
  const text = await answer.text();
  throw new Error(
    firstError(text) ?? `eShoe answered ${answer.status} for the class assignment.`,
  );
}

/** One value eShoe's edit-player form posts back unchanged. */
function editValue(form: string, field: string): string {
  return (
    new RegExp(`name="${field}"[^>]*value="([^"]*)"`, "i").exec(form)?.[1] ?? ""
  );
}

/** The option a form's select has selected. */
function selectedOption(form: string, field: string): string {
  const select =
    new RegExp(`<select[^>]*name="${field}"[^>]*>([\\s\\S]*?)<\\/select>`, "i").exec(
      form,
    )?.[1] ?? "";
  const chosen =
    /<option[^>]*selected[^>]*value="([^"]*)"/i.exec(select) ??
    /<option[^>]*value="([^"]*)"[^>]*selected/i.exec(select);
  return chosen?.[1] ?? "";
}

/** The divisions eShoe's edit form offers, as name and code. */
function divisionOptions(form: string): Array<{ code: string; name: string }> {
  const select =
    /<select[^>]*name="DivisionCode"[^>]*>([\s\S]*?)<\/select>/i.exec(form)?.[1] ??
    "";
  return [...select.matchAll(/<option[^>]*value="([^"]*)"[^>]*>([\s\S]*?)<\/option>/gi)]
    .map((option) => ({ code: option[1], name: strip(option[2]) }))
    .filter((option) => option.code !== "" && option.name !== "");
}

/** The teams eShoe offers on the event, as the edit form lists them. */
function teamOptions(form: string): Array<{ id: number; name: string }> {
  const select =
    /<select[^>]*name="TeamId"[^>]*>([\s\S]*?)<\/select>/i.exec(form)?.[1] ?? "";
  return [...select.matchAll(/<option[^>]*value="(\d+)"[^>]*>([\s\S]*?)<\/option>/gi)]
    .map((option) => ({ id: Number(option[1]), name: strip(option[2]) }))
    .filter((option) => option.id > 0 && option.name !== "");
}

/**
 * Put a player on a team, or on a new team when eShoe has no team of that name.
 *
 * eShoe's edit-player form takes the team either by id or by a new name, and
 * the name it takes is the one the results page prints. The form has the
 * player's own entry average and seed on it, but its division select always
 * opens on the first division, so the division the players page shows is sent
 * instead of the one the form has.
 */
export async function setEshoeTeam(
  session: EshoeSession,
  eventId: number,
  eventPlayerId: number,
  teamName: string,
  divisionName: string,
): Promise<void> {
  signedIn(session);
  const name = teamName.trim();
  if (!name) return;

  const page = await eshoe(
    session,
    `/Home/MyEvents/EditPlayer?EventId=${eventId}&EventPlayerId=${eventPlayerId}`,
  );
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }
  if (page.status >= 400) {
    throw new Error(
      firstError(html) ??
        `eShoe answered ${page.status} for player ${eventPlayerId}.`,
    );
  }
  const token = tokenFrom(html);
  if (!token) throw new Error("eShoe did not send the edit-player form.");
  const form =
    /<form[^>]*action="\/Home\/MyEvents\/EditPlayer"[\s\S]*?<\/form>/i.exec(html)?.[0] ??
    html;

  const existing = teamOptions(form).find(
    (team) => team.name.toLowerCase() === name.toLowerCase(),
  );

  const body = new URLSearchParams();
  body.set("EventPlayerId", editValue(form, "EventPlayerId") || String(eventPlayerId));
  body.set("EventId", editValue(form, "EventId") || String(eventId));
  body.set("FilterClassId", editValue(form, "FilterClassId") || "1");
  body.set("EntryAverage", editValue(form, "EntryAverage"));
  const division = divisionOptions(form).find(
    (option) => option.name.toLowerCase() === divisionName.trim().toLowerCase(),
  );
  body.set(
    "DivisionCode",
    division?.code || selectedOption(form, "DivisionCode"),
  );
  body.set("PlayerSeed", editValue(form, "PlayerSeed") || "0");
  body.set("TeamId", existing ? String(existing.id) : "0");
  body.set("NewTeamName", existing ? "" : name);
  body.set("__RequestVerificationToken", token);

  const answer = await eshoe(session, "/Home/MyEvents/EditPlayer", {
    method: "POST",
    headers: formHeaders(),
    body,
    redirect: "manual",
  });
  if (answer.status >= 200 && answer.status < 400) return;
  const text = await answer.text();
  throw new Error(
    firstError(text) ?? `eShoe answered ${answer.status} for the team ${name}.`,
  );
}

/**
 * The games eShoe lists for one class, counted by the delete links on its
 * games page. One link per game, so the count is eShoe's own.
 */
export async function eshoeGameCount(
  session: EshoeSession,
  eventId: number,
  eventClassId: number,
): Promise<number> {
  signedIn(session);

  const page = await eshoe(
    session,
    `/Home/MyEvents/MyEventGames?EventId=${eventId}&EventClassId=${eventClassId}`,
  );
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }
  if (page.status >= 400) {
    throw new Error(
      firstError(html) ?? `eShoe answered ${page.status} for the games page.`,
    );
  }

  const ids = new Set<string>();
  for (const found of html.matchAll(
    /DeleteOneGameConfirm[^"]*?GameId=(\d+)/g,
  )) {
    ids.add(found[1]);
  }
  return ids.size;
}

/** Clear every game eShoe has for a class, before a new draw is sent. */
async function deleteEshoeGames(
  session: EshoeSession,
  eventId: number,
  eventClassId: number,
): Promise<void> {
  const confirm = `/Home/MyEvents/DeleteGamesConfirm?EventId=${eventId}&EventClassId=${eventClassId}`;
  const page = await eshoe(session, confirm);
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }
  const token = tokenFrom(html);
  if (!token) throw new Error("eShoe did not send the delete form.");

  const answer = await eshoe(
    session,
    `/Home/MyEvents/DeleteGames?EventId=${eventId}&EventClassId=${eventClassId}`,
    {
      method: "POST",
      headers: formHeaders(),
      body: new URLSearchParams({ __RequestVerificationToken: token }),
      redirect: "manual",
    },
  );

  if (answer.status >= 300 && answer.status < 400) {
    if ((answer.headers.get("location") ?? "").includes("Identity/Account/Login")) {
      sessionEnded(session);
      throw new Error("eShoe ended the session. Sign in again.");
    }
    return;
  }
  const body = await answer.text();
  const problem = firstError(body);
  if (problem) throw new Error(problem);
  if (answer.status >= 400) {
    throw new Error(`eShoe answered ${answer.status} and did not clear the games.`);
  }
}

/** One draw as eShoe's Create Games form takes it. */
export type GameBuild = {
  eventId: number;
  /** The class as the desk names it, which is how eShoe's class is found. */
  code: string;
  name: string;
  /** `3,4` or `1-2`. Empty keeps the courts eShoe has on the class. */
  courts: string;
  endAt: number;
  handicapPct: number;
  /** 1 single round robin, 2 double. */
  rounds: number;
  /** Clear the class's games first. Otherwise games already there stop this. */
  replace: boolean;
};

/**
 * Build the class's games in eShoe from the desk's draw.
 *
 * eShoe's Create Games page does the whole round robin in one call: `Rounds`
 * 1 is one full round robin, and 2 plays it twice, which is what a small class
 * does. The class is found
 * by its code first, because the director's book and eShoe name a class the
 * same way. A class that already has games is left alone unless `replace` is
 * set, so a rebuild cannot wipe scores that are already on eShoe.
 */
export async function createEshoeGames(
  session: EshoeSession,
  fields: GameBuild,
): Promise<{ games: number; eventClassId: number; message: string }> {
  signedIn(session);
  if (fields.eventId <= 0) throw new Error("Set the eShoe event id first.");
  if (!fields.code.trim()) throw new Error("Give the class a code first.");

  const classes = await classOnEshoe(session, fields.eventId, [
    fields.code,
    fields.name,
  ]);
  if (!classes) {
    throw new Error(
      `eShoe does not list class ${fields.code} on event ${fields.eventId}. Add the class first.`,
    );
  }
  const wanted = [fields.code, fields.name]
    .map((value) => value.trim().toUpperCase())
    .filter((value) => value !== "");
  const found = classes.find(
    (entry) =>
      wanted.includes(entry.code.trim().toUpperCase()) ||
      wanted.includes(entry.name.trim().toUpperCase()),
  );
  if (!found) {
    throw new Error(
      `eShoe does not list class ${fields.code} on event ${fields.eventId}. Add the class first.`,
    );
  }
  const eventClassId = found.eventClassId;

  const before = await eshoeGameCount(session, fields.eventId, eventClassId);
  if (before > 0 && !fields.replace) {
    throw new Error(
      `eShoe already has ${before} game${before === 1 ? "" : "s"} for class ${fields.code}. Replace them to send this draw.`,
    );
  }
  if (before > 0) {
    await deleteEshoeGames(session, fields.eventId, eventClassId);
    const cleared = await eshoeGameCount(session, fields.eventId, eventClassId);
    if (cleared > 0) {
      throw new Error(
        `eShoe did not clear the ${cleared} game${cleared === 1 ? "" : "s"} on class ${fields.code}. Open eShoe and delete them there.`,
      );
    }
  }

  const query = `/Home/MyEvents/CreateGames?EventId=${fields.eventId}&EventClassId=${eventClassId}`;
  const page = await eshoe(session, query);
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }
  const token = tokenFrom(html);
  if (!token) throw new Error("eShoe did not send the Create Games form.");

  // A blank field keeps what eShoe has on the class, which is the same rule
  // the class form follows.
  const courts = fields.courts.trim() || inputValue(html, "Courts").trim();
  const endAt = fields.endAt > 0 ? fields.endAt : Number(inputValue(html, "EndAtShoesPoints")) || 0;
  const handicapPct =
    fields.handicapPct > 0
      ? fields.handicapPct
      : Number(inputValue(html, "HandicapPct")) || 0;

  const answer = await eshoe(session, "/Home/MyEvents/CreateGames", {
    method: "POST",
    headers: formHeaders(),
    body: new URLSearchParams({
      EventId: String(fields.eventId),
      EventClassId: String(eventClassId),
      Courts: courts,
      // The rounds the desk drew: one full round robin, or two.
      Rounds: String(fields.rounds === 2 ? 2 : 1),
      EndAtShoesPoints: String(endAt),
      HandicapPct: String(handicapPct),
      __RequestVerificationToken: token,
    }),
    redirect: "manual",
  });

  if (answer.status >= 300 && answer.status < 400) {
    if ((answer.headers.get("location") ?? "").includes("Identity/Account/Login")) {
      sessionEnded(session);
      throw new Error("eShoe ended the session. Sign in again.");
    }
  } else {
    const body = await answer.text();
    throw new Error(
      firstError(body) ?? `eShoe answered ${answer.status} and did not build the games.`,
    );
  }

  // eShoe answers the form even when it builds nothing, so the games are
  // counted on its own page before the desk calls it done.
  let games = 0;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 600);
      });
    }
    games = await eshoeGameCount(session, fields.eventId, eventClassId);
    if (games > 0) break;
  }
  if (games === 0) {
    throw new Error(
      `eShoe took the form but lists no games for class ${fields.code}. Open eShoe and press Create Games there.`,
    );
  }

  return {
    games,
    eventClassId,
    message: `eShoe has ${games} games for class ${fields.code}.`,
  };
}

function inputValue(html: string, name: string): string {
  return new RegExp(`name="${name}"[^>]*value="([^"]*)"`).exec(html)?.[1] ?? "";
}

function selectedValue(html: string, name: string): string {
  return (
    new RegExp(
      `<select[^>]*name="${name}"[\\s\\S]*?<option selected="selected" value="([^"]*)"`,
    ).exec(html)?.[1] ?? ""
  );
}

/**
 * Every class on an event, read from eShoe's own class form.
 *
 * The public class list carries only the code and the game end, so the rest of
 * the setup — the time of play, the handicap, the tie-break, the pairing, the
 * courts and the division — is read from the form one class at a time.
 */
export async function eshoeClassDetails(
  session: EshoeSession,
  eventId: number,
): Promise<ClassDetail[]> {
  signedIn(session);

  const listed = await eshoeSessionClassList(session, eventId);
  const details: ClassDetail[] = [];
  for (const entry of listed) {
    try {
      const page = await eshoe(
        session,
        `/Home/MyEvents/EditClass?EventId=${eventId}&EventClassId=${entry.eventClassId}`,
      );
      const html = await page.text();
      if (isLoginWall(html)) {
        sessionEnded(session);
        throw new Error("eShoe ended the session. Sign in again.");
      }
      details.push({
        eventClassId: entry.eventClassId,
        code: inputValue(html, "ClassCode").trim(),
        name: inputValue(html, "ClassName").trim(),
        timeOfPlay: inputValue(html, "TimeOfPlay").trim(),
        handicapPct: Number(inputValue(html, "HandicapPct")) || 0,
        tieBreaker: Number(selectedValue(html, "TieBreakerFormat")) || 1,
        pairing: Number(selectedValue(html, "PairingFormat")) || 1,
        gameEnd: Number(selectedValue(html, "GameEndFormat")) === 2 ? 2 : 1,
        endAt: Number(inputValue(html, "EndAtShoesPoints")) || 0,
        courts: inputValue(html, "Courts").trim(),
        division: selectedValue(html, "DivisionCode") || "NN",
      });
    } catch {
      // A class that will not open is left out, not fatal.
    }
  }
  return details;
}

/**
 * Add or edit one class.
 *
 * The form is read first, because the token in it is tied to the session's
 * antiforgery cookie; posting a token from another page, or an old one, is
 * refused. Every value is sent as the page sends it.
 */
export async function saveEshoeClass(
  session: EshoeSession,
  fields: ClassForm,
): Promise<{ message: string; classes: ClassSummary[] }> {
  signedIn(session);

  const query = `/Home/MyEvents/EditClass?EventId=${fields.eventId}${
    fields.eventClassId > 0 ? `&EventClassId=${fields.eventClassId}` : ""
  }`;
  const page = await eshoe(session, query);
  const html = await page.text();
  if (isLoginWall(html)) {
    sessionEnded(session);
    throw new Error("eShoe ended the session. Sign in again.");
  }
  const token = tokenFrom(html);
  if (!token) throw new Error("eShoe did not send the class form.");

  // Fields the desk does not model stay as eShoe has them. Otherwise editing a
  // class here would wipe what the director set on eShoe.
  const valueOf = (name: string): string | null => {
    const input = new RegExp(`name="${name}"[^>]*value="([^"]*)"`).exec(html);
    if (input) return input[1];
    const select = new RegExp(
      `<select[^>]*name="${name}"[\\s\\S]*?<option selected="selected" value="([^"]*)"`,
    ).exec(html);
    return select?.[1] ?? null;
  };
  const editing = fields.eventClassId > 0;
  // A blank field means the desk has nothing to say about it, so eShoe's value
  // stays. That keeps a book written before the field existed from wiping what
  // the director set on eShoe.
  const timeOfPlay =
    fields.timeOfPlay?.trim() ||
    (editing ? valueOf("TimeOfPlay") : null) ||
    `1970-01-01T08:00:00`;
  const courts =
    fields.courts === null
      ? ((editing ? valueOf("Courts") : null) ?? "")
      : fields.courts.trim();
  const division =
    fields.division === null
      ? ((editing ? valueOf("DivisionCode") : null) ?? "NN")
      : fields.division.trim() || "NN";

  const answer = await eshoe(session, "/Home/MyEvents/EditClass", {
    method: "POST",
    headers: formHeaders(),
    body: new URLSearchParams({
      EventId: String(fields.eventId),
      EventClassId: String(fields.eventClassId),
      ClassCode: fields.code.slice(0, 10),
      ClassName: fields.name.slice(0, 50),
      TimeOfPlay: timeOfPlay,
      HandicapPct: String(fields.handicapPct),
      TieBreakerFormat: String(fields.tieBreaker),
      PairingFormat: String(fields.pairing),
      GameEndFormat: String(fields.gameEnd),
      EndAtShoesPoints: String(fields.endAt),
      Courts: courts,
      DivisionCode: division,
      __RequestVerificationToken: token,
    }),
    redirect: "manual",
  });

  const location = answer.headers.get("location") ?? "";
  if (answer.status >= 300 && answer.status < 400) {
    if (location.includes("Identity/Account/Login")) {
      sessionEnded(session);
      throw new Error("eShoe ended the session. Sign in again.");
    }
    // eShoe answers its own forms with a redirect, which is how it says a save
    // was taken. That is not the same as the class being on the event, so the
    // list is read back before the desk calls it done.
    const classes = await classOnEshoe(session, fields.eventId, [
      fields.code,
      fields.name,
    ]);
    if (!classes) {
      throw new Error(
        `eShoe took the form but does not list class ${fields.code} on event ${fields.eventId}. Open eShoe and look at the event's classes.`,
      );
    }
    return {
      message: `Class ${fields.code} ${
        fields.eventClassId > 0 ? "updated" : "added"
      } in eShoe. eShoe lists ${classes
        .map((entry) => entry.code || entry.name)
        .join(", ")}.`,
      classes,
    };
  }

  const body = await answer.text();
  throw new Error(
    firstError(body) ?? `eShoe answered ${answer.status} and did not save.`,
  );
}

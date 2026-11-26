const group = "ИИ/б-26-1-о";
const mirror = "https://sevsu.su/";
const buttons = {today: "📅 На сегодня", tomorrow: "📅 На завтра", week: "🗓 На неделю"};
const commands = {"/today": "today", "/tomorrow": "tomorrow", "/week": "week"};
const keyboard = {keyboard: [[{text: buttons.today}, {text: buttons.tomorrow}], [{text: buttons.week}]], resize_keyboard: true, is_persistent: true};
const dayMs = 86400000;
const weekMs = 7 * dayMs;
const fall2026Start = Date.UTC(2026, 7, 31);
const fall2026End = Date.UTC(2027, 0, 1);
const telegramPath = "/telegram";
const setupPath = "/setup";
const weekdays = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
const months = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const dayDivider = "\n\n──────────\n\n";
const welcome = "<b>Какие нахуй пары?</b>\n\nПогнали за пивом! 🍻";
const bells = [null, "08:30–10:00", "10:10–11:40", "11:50–13:20", "14:00–15:30", "15:45–17:15", "17:25–18:55", "19:05–20:35"];
const lessonTypes = ["Лекция", "Лабораторная", "Практика"];
const setupForm = `<!doctype html>
<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Подключение Telegram</title>
<h1>Подключение Telegram</h1>
<form method="post" action="/setup">
  <label>Секрет вебхука <input type="password" name="secret" autocomplete="off" required></label>
  <button type="submit">Подключить</button>
</form></html>`;

let cachedSemester;

async function mirrorGet(url, accept) {
  const path = new URL(url).pathname;
  let response;
  try {
    response = await fetch(url, {headers: {Accept: accept}, signal: AbortSignal.timeout(12000)});
  } catch (error) {
    throw new Error(`sevsu.su${path} request failed (${error.name})`);
  }
  if (!response.ok) throw new Error(`sevsu.su${path} returned HTTP ${response.status}`);
  return response;
}

async function getSemesterStart(now) {
  if (cachedSemester?.until > now) return cachedSemester.start;
  const page = await (await mirrorGet(mirror, "text/html")).text();
  const match = page.match(/\bsemStart\s*=\s*new Date\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)/);
  if (!match) throw new Error("sevsu.su homepage is missing the semester start date");
  const [, year, month, day] = match.map(Number);
  const start = Date.UTC(year, month, day);
  cachedSemester = {start, until: now + 60 * 60 * 1000};
  return start;
}

function htmlField(value) {
  const chars = Array.from(String(value).trim().replace(/\s+/g, " "));
  const text = chars.length > 250 ? `${chars.slice(0, 250).join("")}…` : chars.join("");
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function lessonText(lesson) {
  const lines = [`<b>${htmlField(lesson.lesson)}</b>`];
  const details = [lessonTypes[lesson.type]].filter(Boolean);
  if (lesson.subgroup && String(lesson.subgroup) !== "0") details.push(`<b>Подгруппа ${htmlField(lesson.subgroup)}</b>`);
  if (lesson.location) details.push(`📍 ${htmlField(lesson.location)}`);
  if (details.length) lines.push(details.join(" · "));
  if (lesson.teacher) lines.push(`👤 ${htmlField(lesson.teacher)}`);
  return lines.join("\n");
}

function daysFor(period, now) {
  const localDate = new Date(now + 3 * 60 * 60 * 1000);
  const today = localDate.setUTCHours(0, 0, 0, 0);
  if (period === "week") {
    const monday = today - ((localDate.getUTCDay() + 6) % 7) * dayMs;
    return Array.from({length: 7}, (_, i) => new Date(monday + i * dayMs));
  }
  return [new Date(period === "tomorrow" ? today + dayMs : today)];
}

function dayDate(day) {
  return `${day.getUTCDate()} ${months[day.getUTCMonth()]}`;
}

function dayLabel(day) {
  return `${weekdays[day.getUTCDay()]}, ${dayDate(day)}`;
}

function weekLabel(first, last) {
  return first.getUTCMonth() === last.getUTCMonth()
    ? `${first.getUTCDate()}–${dayDate(last)}`
    : `${dayDate(first)} — ${dayDate(last)}`;
}

async function getWeek(week) {
  const query = new URLSearchParams({group, week: String(week)});
  const response = await mirrorGet(`${mirror}api/schedule?${query}`, "application/json");
  const data = await response.json().catch(() => null);
  if (data?.ok !== true || typeof data.group_name !== "string" || data.group_name.toLowerCase() !== group.toLowerCase() || !Array.isArray(data.schedule)) {
    throw new Error(`sevsu.su/api/schedule returned an unexpected response for week ${week}`);
  }
  return data.schedule;
}

async function loadSchedules(days, semesterStart) {
  const weeks = days.map(day => Math.floor((day.getTime() - semesterStart) / weekMs) + 1);
  const requestedWeeks = [...new Set(weeks.filter(week => week > 0))];
  const entries = await Promise.all(requestedWeeks.map(async week => [week, await getWeek(week)]));
  return {weeks, schedules: new Map(entries)};
}

function matchesWeekDates(schedules, semesterStart) {
  return [...schedules].every(([week, lessons]) => {
    const start = semesterStart + (week - 1) * weekMs;
    return lessons.every(lesson => {
      const date = Date.parse(lesson?.date);
      return date >= start && date < start + weekMs;
    });
  });
}

async function getSchedules(days, now) {
  if (days[0].getTime() >= fall2026Start && days[days.length - 1].getTime() < fall2026End) {
    const result = await loadSchedules(days, fall2026Start);
    if (matchesWeekDates(result.schedules, fall2026Start)) return result;
    console.warn("sevsu.su returned dates outside the requested week; rechecking the semester start date");
  }
  const semesterStart = await getSemesterStart(now);
  const result = await loadSchedules(days, semesterStart);
  if (!matchesWeekDates(result.schedules, semesterStart)) {
    throw new Error("sevsu.su returned dates outside the requested week");
  }
  return result;
}

function daySchedule(day, week) {
  if (!week?.length) return "Расписание пока не опубликовано.";
  const iso = day.toISOString().slice(0, 10);
  const lessons = week
    .filter(lesson => lesson.date === iso)
    .sort((a, b) => a.n - b.n || Number(a.subgroup || 0) - Number(b.subgroup || 0));
  if (!lessons.length) return "☕ Пар нет.";

  const slots = new Map();
  for (const lesson of lessons) {
    const number = Number(lesson.n);
    if (!slots.has(number)) slots.set(number, []);
    slots.get(number).push(lessonText(lesson));
  }
  return [...slots].map(([number, entries]) => {
    const heading = bells[number] ? `<b>${bells[number]}</b> · ${number}-я пара` : `<b>Пара №${number}</b>`;
    return `🕒 ${heading}\n${entries.join("\n\n")}`;
  }).join("\n\n");
}

export async function scheduleText(period, now = Date.now()) {
  const days = daysFor(period, now);
  const weekly = period === "week";
  const title = weekly ? "🗓 Расписание на неделю" : `📅 ${dayLabel(days[0])}`;
  const subtitle = weekly ? `${weekLabel(days[0], days[6])} · ИИ/Б-26-1-о` : "Группа ИИ/Б-26-1-о";
  const header = `<b>${title}</b>\n<i>${subtitle}</i>`;
  try {
    const {weeks, schedules} = await getSchedules(days, now);
    if (![...schedules.values()].some(schedule => schedule.length)) {
      return `${header}\n\nРасписание пока не опубликовано.`;
    }
    const blocks = days.map((day, i) => {
      const schedule = daySchedule(day, schedules.get(weeks[i]));
      return weekly ? `<b>📅 ${dayLabel(day)}</b>\n\n${schedule}` : schedule;
    });
    return `${header}\n\n${blocks.join(dayDivider)}`;
  } catch (error) {
    console.warn("Schedule request failed", error.message);
    return `${header}\n\nНе удалось загрузить расписание. Попробуй позже.`;
  }
}

async function callTelegram(env, method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok || !(await response.json()).ok) throw new Error("Telegram request failed");
}

function splitMessages(text) {
  const parts = [];
  const limit = 4000;
  while (text.length > limit) {
    const day = text.lastIndexOf(dayDivider, limit);
    const slot = text.lastIndexOf("\n\n🕒", limit);
    const paragraph = text.lastIndexOf("\n\n", limit);
    const line = text.lastIndexOf("\n", limit);
    const safeLimit = /[\uD800-\uDBFF]/.test(text[limit - 1]) ? limit - 1 : limit;
    const end = [day, slot, paragraph, line, safeLimit].find(index => index > 0);
    parts.push(text.slice(0, end));
    text = text.slice(end + (day > 0 ? dayDivider.length : 0)).trimStart();
  }
  return [...parts, text];
}

async function registerWebhook(request, env) {
  if (request.method === "GET") {
    return new Response(setupForm, {headers: {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}});
  }
  if (request.method !== "POST") return new Response(null, {status: 405});
  if (!env.BOT_TOKEN || !env.WEBHOOK_SECRET) return new Response("Секреты ещё не заданы.", {status: 503});

  let form;
  try {
    form = await request.formData();
  } catch {
    return new Response(null, {status: 400});
  }
  if (form.get("secret") !== env.WEBHOOK_SECRET) return new Response("Неверный секрет.", {status: 403});

  const url = new URL(telegramPath, request.url).toString();
  try {
    await callTelegram(env, "setWebhook", {url, secret_token: env.WEBHOOK_SECRET, allowed_updates: ["message"], max_connections: 2});
  } catch {
    return new Response("Telegram не подтвердил подключение вебхука.", {status: 502});
  }
  return new Response("Telegram подключён. Открой бота и нажми «Старт».");
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === setupPath) return registerWebhook(request, env);
    if (path !== telegramPath || request.method !== "POST") return new Response(null, {status: 404});
    if (!env.WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response(null, {status: 403});
    }

    const update = await request.json().catch(() => null);
    const message = update?.message;
    if (message?.chat?.type !== "private" || typeof message.text !== "string") return new Response("OK");
    const text = message.text.trim();
    const command = text.split(/\s+/, 1)[0].split("@", 1)[0];
    const period = Object.keys(buttons).find(key => buttons[key] === text) ?? (command.startsWith("/") ? commands[command] : undefined);
    let answer;
    if (period) {
      answer = await scheduleText(period);
    } else if (command === "/start") {
      answer = welcome;
    } else if (command === "/help") {
      answer = "Расписание СевГУ для группы ИИ/Б-26-1-о. Выбери сегодня, завтра или всю неделю.";
    } else {
      return new Response("OK");
    }
    const reply = {
      chat_id: message.chat.id,
      parse_mode: "HTML",
      reply_markup: keyboard,
      link_preview_options: {is_disabled: true},
    };
    const parts = splitMessages(answer);
    let last = parts.pop();
    try {
      for (const part of parts) await callTelegram(env, "sendMessage", {...reply, text: part});
    } catch {
      last = "Не удалось отправить расписание целиком. Попробуй ещё раз.";
    }
    return Response.json({method: "sendMessage", ...reply, text: last});
  },
};

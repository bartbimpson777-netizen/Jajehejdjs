import { maps } from "./maps.js";
import { agents, skins, gear, modes, vehicles } from "./game.js";
export const $ = (s) => document.getElementById(s);
const paths = {
  flag: "M5 22V3m0 1c6-6 10 5 16 0v10c-6 5-10-6-16 0",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  users:
    "M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21v-2q0-5 8-5t8 5v2M17 5q6 3 0 7m2 3q4 1 3 6",
  settings:
    "M9 5l1-3h4l1 3 2 1 3-.4 2 3-2 2.4v2l2 2.4-2 3-3-.4-2 1-1 3h-4l-1-3-2-1-3 .4-2-3L4 13v-2L2 8.6l2-3L7 6zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  sound: "M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14",
  mute: "M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6",
  full: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  next: "M7 4l8 8-8 8",
  prev: "M16 4l-8 8 8 8",
  check: "M4 13l5 5L20 6",
  tank: "M3 14h18l-2 5H5zM6 11l2-5h7l2 5zm10-3h7",
  plane: "M2 14l8-6 1-6h2l1 6 8 6v2l-8-2v5l2 2v1l-4-1-4 1v-1l2-2v-5l-8 2z",
  aim: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v7m0 8v7M1 12h7m8 0h7",
  fire: "M14 5q4-3 7-2 1 3-2 7L9 20l-5-5zM3 17l4 4M12 7l5 5",
  jump: "M12 22V3m-7 7 7-7 7 7",
  duck: "M12 2v18M5 13l7 7 7-7",
  knife: "M21 2l-1 8-10 8-4-4zM4 12l8 8m-5-4-5 5",
  reload: "M4 10a8 8 0 1 1 1 7M3 4v7h7",
  pause: "M8 5v14m8-14v14",
  leave: "M12 3H4v18h8m-3-9h13l-5-5m5 5-5 5",
  camera: "M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  close: "M4 4l16 16M20 4 4 20",
  levels: "M3 20v-4h3v4zm7 0v-9h3v9zm7 0V5h3v15z",
  cross: "M12 4v16M4 12h16",
};
export const icon = (k) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[k] +
  '"/></svg>';
const logo =
  '<div class="brand"><svg viewBox="0 0 50 40" fill="currentColor"><path d="M0 39 15 1h34l-4 10H22L11 39zm15 0 10-25h19l-4 10h-8l7 15H27l-4-9-3 9z"/></svg>RIFT<span>FRONT</span></div>';
export const levels = ["Новичок", "Ветеран", "Элита"];
const choose = (key, values, selected) =>
  values
    .map(
      ([id, text]) =>
        '<button data-k="' +
        key +
        '" data-v="' +
        id +
        '" class="option ' +
        (id === selected ? "on" : "") +
        '">' +
        text +
        (id === selected ? icon("check") : "") +
        "</button>",
    )
    .join("");
const swatches = (key, sel) =>
  '<div class="colors">' +
  skins
    .map(
      ([name, color], i) =>
        '<button aria-label="' +
        name +
        '" class="' +
        (sel === i ? "on" : "") +
        '" data-k="' +
        key +
        '" data-v="' +
        i +
        '" style="--c:#' +
        color.toString(16).padStart(6, "0") +
        '"></button>',
    )
    .join("") +
  "</div>";
export function menu(o, tab) {
  let m = maps[o.map],
    slot = o.slot,
    veh = modes(o.map),
    detail = "";
  $("art").className = tab ? "studio" : m.cover;
  let header =
    "<header>" +
    logo +
    "<nav>" +
    ["Играть", "Арсенал", "Бойцы", "Техника"]
      .map(
        (s, i) =>
          '<button class="' +
          (tab === i ? "active" : "") +
          '" data-k="tab" data-v="' +
          i +
          '">' +
          s +
          "</button>",
      )
      .join("") +
    '</nav><aside><button aria-label="Звук" data-k="mute">' +
    icon(o.sound ? "sound" : "mute") +
    '</button><button aria-label="На весь экран" data-k="full">' +
    icon("full") +
    '</button><button aria-label="Настройки" data-k="config">' +
    icon("settings") +
    "</button></aside></header>";
  if (!tab) {
    $("menu").innerHTML =
      header +
      `<article><div class="eyebrow">${icon("flag")} ЗАХВАТ <em></em> 8 НА 8</div>
 <h1>${m.name}</h1>
 <div class="info">${icon("pin")}${m.env}<i></i>${icon("users")}Пехота${o.map === 1 ? "" : "<i></i>" + icon("tank") + "Бронетехника"}${!o.map ? "<i></i>" + icon("plane") + "Авиация" : ""}</div></article>
 <footer><section class="maps"><label>Выбор карты</label><div>${maps.map((v, i) => `<button data-k="map" data-v="${i}" class="map ${v.cover} ${i === o.map ? "on" : ""}"><small>0${i + 1}</small>${i === o.map ? icon("check") : ""}<b>${v.name}</b></button>`).join("")}</div></section>
 <section class="launch"><button data-k="deploy">${icon(o.mode === 2 || o.mode === 5 ? "plane" : o.mode ? "tank" : "users")}${o.mode ? gear[3 + o.mode][0] : "Пехота"}<i></i>${levels[o.level]}${icon("next")}</button><button class="primary" data-k="start">В бой <span>❯❯</span></button></section></footer>`;
    return;
  }
  if (tab === 1) {
    let id = slot ? 3 : o.weapon,
      k = slot ? "blade" : "skin",
      g = gear[id];
    detail = `<label>Снаряжение</label><div class="opts">${choose(
      "gun",
      gear.slice(0, 4).map((w, i) => [i, i === 3 ? "Нож" : w[0]]),
      id,
    )}</div>
 ${
   slot
     ? '<label>Форма клинка</label><div class="opts">' +
       choose(
         "knife",
         [
           [0, "Прямой"],
           [1, "Крюк"],
         ],
         o.knife,
       ) +
       "</div>"
     : ""
 }
 <label>Скин · ${skins[o[k]][0]}</label>${swatches(k, o[k])}
 <p>${g[1]} &nbsp; / &nbsp; Урон ${g[4]}${slot ? "" : " &nbsp; / &nbsp; Магазин " + g[2]}</p>`;
  } else if (tab === 2) {
    let ag = agents[o.agent];
    detail = `<label>Выбор бойца</label><div class="opts">${choose(
      "agent",
      agents.map((a, i) => [i, a[0]]),
      o.agent,
    )}</div>
 <h2>${ag[1]}</h2><p>${ag[4]} · ${ag[2]} HP</p><label>Цвет бойца «Фантом»</label>${swatches("suit", o.suit)}`;
  } else {
    let g = gear[o.show + 3];
    detail = `<label>Ангар</label><div class="opts">${choose(
      "show",
      gear.slice(4).map((w, i) => [i + 1, w[0]]),
      o.show,
    )}</div>
 <h2>${g[1]}</h2><p>${vehicles[o.show][0]} HP · ${g[2]} зарядов · Урон ${g[4]}</p><p>${maps
   .filter((_, i) => modes(i).includes(o.show))
   .map((x) => x.name)
   .join(" / ")}</p>`;
  }
  $("menu").innerHTML =
    header +
    '<div class="panel">' +
    detail +
    '<button class="primary" data-k="apply">' +
    (tab === 3 && !veh.includes(o.show) ? "Выбрать на перевале" : "Выбрать") +
    icon("check") +
    '</button></div><div id="spin">↔ &nbsp; Вращать модель</div>';
}
export function dialog(o, type, game) {
  let body = "";
  if (type === "deploy")
    body =
      '<h2>Высадка</h2><label>Сложность ботов</label><div class="opts">' +
      choose(
        "level",
        levels.map((s, i) => [i, s]),
        o.level,
      ) +
      "</div><label>На старте · " +
      maps[o.map].name +
      '</label><div class="opts">' +
      choose(
        "mode",
        modes(o.map).map((i) => [i, i ? gear[i + 3][0] : "Пехота"]),
        o.mode,
      ) +
      "</div>";
  if (type === "config" || type === "pause")
    body =
      (type === "pause" ? "<h2>Пауза</h2>" : "<h2>Настройки</h2>") +
      '<label>Целевая частота · адаптивное разрешение</label><div class="opts">' +
      choose(
        "fps",
        [
          [60, "60 FPS"],
          [90, "90 FPS"],
          [120, "120 FPS"],
        ],
        o.fps,
      ) +
      '</div><div class="opts">' +
      choose(
        "quality",
        [
          [0, "Скорость"],
          [1, "Качество"],
        ],
        o.quality,
      ) +
      choose("sound", [[+!o.sound, o.sound ? "Звук вкл." : "Звук выкл."]], -1) +
      "</div><label>Чувствительность · " +
      o.sens +
      '%</label><input aria-label="Чувствительность" id="sense" type="range" min="35" max="185" step="5" value="' +
      o.sens +
      '"><p>Слева движение, справа обзор. Приседание на бегу — подкат. На ПК WASD, мышь, R, C, пробел, Q, V, Esc.</p>';
  if (type === "end") {
    let [a, b] = game.score.map(Math.floor);
    body =
      "<h2>" +
      (a === b ? "Ничья" : a > b ? "Победа" : "Поражение") +
      "</h2><h1>" +
      a +
      " — " +
      b +
      "</h1><p>" +
      game.me.kills +
      " устранений · " +
      game.me.deaths +
      " смертей</p>";
  }
  $("dialog").hidden = false;
  $("dialog").innerHTML =
    '<div class="modal">' +
    body +
    '<div class="opts">' +
    (type === "pause" || type === "end"
      ? '<button class="option" data-k="home">В меню</button>'
      : "") +
    '<button class="primary" data-k="' +
    (type === "end" ? "start" : "ok") +
    '">' +
    (type === "end" ? "Ещё бой" : type === "pause" ? "Продолжить" : "Готово") +
    "</button></div></div>";
}
